import {
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
  ThingsList,
  ShareList,
  until,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { ThingBlocks } from "@earendil-works/pi-roam/v1/server";
import {
  type Cursor,
  validatePage,
  validSource,
  exact,
  record,
  requireValid as check,
  fingerprint,
} from "./inbox.ts";
const tool = "bot_inbox";
const builtins = ["skills", "search", "describe", "call", "execute", "resume"];
const endpoint =
  /^https:\/\/mcp\.executor\.sh\/mcp\?connection=[A-Za-z0-9][A-Za-z0-9_-]{15,63}(?:&tool_mode=per-app)?$/;

function only<T>(values: readonly T[]): T;
function only(values: unknown): unknown;
function only(values: unknown) {
  check(Array.isArray(values) && values.length === 1);
  return values[0];
}
function readCursor(request: unknown, bot: string): Cursor | undefined {
  if (request === undefined || exact(request)) return;
  check(exact(request, "source", "after"));
  const { source, after } = request;
  check(validSource(source, bot));
  check(typeof after === "number" && Number.isSafeInteger(after) && after >= 0);
  return { source, after };
}

// A completed execution must confirm exactly the requested operation twice:
// in the tool log and in the per-app router's CallOutcome.
function page(value: unknown, bot: string, cursor?: Cursor) {
  check(record(value) && value.status === "completed");
  const { unavailableApps, execution } = value;
  check(Array.isArray(unavailableApps) && !unavailableApps.length);
  check(record(execution) && execution.ok === true);
  const path = `tools["bot-inbox"].${bot}.changes`;
  const call = only(execution.toolCalls);
  check(record(call) && call.name === path && call.outcome === "success");
  const outcome = execution.value;
  check(exact(outcome, "path", "ok", "value"));
  check(outcome.path === path && outcome.ok === true);
  const { source, head, ids } = validatePage(outcome.value, bot, cursor);
  return cursor ? { source, head, after: cursor.after, ids } : { source, head };
}

function result(raw: unknown, bot: string, cursor?: Cursor) {
  check(record(raw) && (raw.isError === undefined || raw.isError === false));
  const { structuredContent, content = [] } = raw;
  check(Array.isArray(content));
  if (!content.length) return page(structuredContent, bot, cursor);
  const block = only(content);
  check(exact(block, "type", "text") && block.type === "text");
  check(typeof block.text === "string" && block.text.length <= 4096);
  const parsed = page(JSON.parse(block.text), bot, cursor);
  if (structuredContent !== undefined) {
    const data = page(structuredContent, bot, cursor);
    check(JSON.stringify(data) === JSON.stringify(parsed));
  }
  return parsed;
}

function checkSchema(schema: unknown, operation: string) {
  check(record(schema) && schema.type === "object");
  const { properties, required = [] } = schema;
  check(exact(properties, "operation", "input"));
  check(
    Array.isArray(required) &&
      required.every((k) => k === "operation" || k === "input"),
  );
  const op = properties.operation;
  check(record(op));
  if (op.enum === undefined) return check(op.const === operation);
  check(only(op.enum) === operation);
  check(op.const === undefined || op.const === operation);
}

// Holding an MCP thing can connect, even to a program. Previews inspect only
// placement, sharing and policy; keep those live through the entire read.
export async function inboxSource(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  request?: {} | Cursor,
  expectedKey?: string,
  ready?: () => Promise<boolean>,
): Promise<{ key: string; bot: string; page?: unknown }> {
  try {
    const { abortSignal } = ctx;
    check(ctx.principal?.kind === "server" && abortSignal && session);
    abortSignal.throwIfAborted();
    const kind = McpServerKind.name;
    const list = await ctx.get(ThingsList, {
      workspace: session,
      kind,
      from: "here",
    });
    const watch = await list.list.watch(ctx);
    let shareWatch;
    try {
      const local = () => {
        const matches = list.list.value.rows.filter(
          (r) => r.from === null && r.name.startsWith("inbox_"),
        );
        const r = only(matches);
        check(r.kind === kind && r.kept === null && r.blocked === null);
        check(r.hidden === false && r.available === true && r.letIn === true);
        check(/^inbox_[a-z][a-z0-9_]{0,23}$/.test(r.name));
        return r;
      };
      const { thing, name } = local();
      const bot = name.slice("inbox_".length);
      const operation = `${bot}.changes`;
      const target = { workspace: session, thing };
      const policy = await ctx.get(ThingBlocks, { thing, kind });
      const shares = await ctx.get(ShareList, target);
      shareWatch = await shares.list.watch(ctx);
      const destination = () => {
        abortSignal.throwIfAborted();
        if (shares.state) check(shares.state.value.kind === "live");
        const share = only(shares.list.value.rows);
        check(share.owner === true && share.party.kind === "person");
        const row = local();
        check(list.state.value.kind === "live");
        check(row.thing === thing && row.name === name);
        const { block, runs } = policy.judged.value;
        check(policy.state.value.kind === "live" && block === null);
        check(runs?.kind === "url" && endpoint.test(runs.url));
        return runs.url;
      };
      const url = destination();
      const key = fingerprint(session, thing, url, name, operation);
      if (request === undefined && expectedKey === undefined)
        return { key, bot };
      check(key === expectedKey);
      const cursor = readCursor(request, bot);
      if (ready) check((await ready()) && destination() === url);
      const ref = await ctx.get(McpServerKind.contract, target);
      const identity = () => {
        check(destination() === url && ref.state.value.kind === "live");
        const server = withTicks(ref, "read", "edit", "use");
        check(server);
        check(server.name.value === name && server.alias.value === name);
        const transport = server.transport.value;
        check(transport?.kind === "http" && transport.url === url);
        check(server.source.value === null && server.signedIn.value === true);
        return server;
      };
      const { status } = identity();
      if (request === undefined) return { key, bot }; // Sign-in check only.
      if (status.value.kind === "connecting")
        await until(
          status,
          (s) => s.kind !== "connecting" || s.problem !== null,
          ctx,
        );
      const wrapper = () => {
        const server = identity();
        check(server.status.value.kind === "connected");
        const names = server.tools.value.map((t) => t.name);
        check(new Set(names).size === names.length);
        check(only(names.filter((n) => !builtins.includes(n))) === tool);
        const schemas = server.inputSchemas.value;
        check(exact(schemas, ...names));
        checkSchema(schemas[tool], operation);
        return server;
      };
      if (ready) check(await ready());
      const raw = await wrapper().call(
        { tool, arguments: { operation, input: { ...cursor } } },
        ctx,
      );
      if (ready) check(await ready());
      wrapper();
      return { key, bot, page: result(raw, bot, cursor) };
    } finally {
      await Promise.all([watch.stop(), shareWatch?.stop()]);
    }
  } catch {
    throw Error("Bot Inbox source unavailable");
  }
}
