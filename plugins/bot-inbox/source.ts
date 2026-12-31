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
import {
  McpConnectionClosedError,
  McpHttpError,
  McpSessionExpiredError,
  McpTimeoutError,
  ThingBlocks,
} from "@earendil-works/pi-roam/v1/server";
import {
  TemporaryRead,
  type Cursor,
  type InboxIdentity,
  validatePage,
  validSource,
  exact,
  record,
  requireValid as check,
  fingerprint,
} from "./inbox.ts";
// Check transport failures only. Neither an MCP tool result nor provider text
// can opt into recovery. No extra call: the next authorized slot owns the read.
const temporaryHttp = (status: unknown) =>
  status === 408 || status === 502 || status === 503 || status === 504;
function interrupted(error: unknown) {
  if (error instanceof McpHttpError)
    return (
      error instanceof McpSessionExpiredError || temporaryHttp(error.status)
    );
  if (
    error instanceof McpTimeoutError ||
    error instanceof McpConnectionClosedError
  )
    return true;
  if (!record(error)) return false;
  const code =
    error.code ?? (record(error.cause) ? error.cause.code : undefined);
  return (
    typeof code === "string" &&
    [
      "ECONNRESET",
      "ECONNREFUSED",
      "ETIMEDOUT",
      "EAI_AGAIN",
      "ENETUNREACH",
      "EHOSTUNREACH",
      "EPIPE",
      "UND_ERR_SOCKET",
      "UND_ERR_CONNECT_TIMEOUT",
      "UND_ERR_HEADERS_TIMEOUT",
      "UND_ERR_BODY_TIMEOUT",
    ].includes(code)
  );
}

// After a disconnect the native MCP host may still be reconnecting at the
// next tick. Do not classify arbitrary error strings as HTTP responses.
function reconnecting(problem: { message?: unknown; details: string }) {
  const m = problem.message;
  if (record(m) && m.namespace === "pi.mcp") {
    if (m.key === "timedOut" || m.key === "closed") return true;
    if (m.key === "httpStatus")
      return Array.isArray(m.params) && temporaryHttp(m.params[0]);
    if (m.key !== "unreachable") return false;
  }
  return /^(fetch failed|ECONNRESET|ETIMEDOUT|socket hang up)$/.test(
    problem.details,
  );
}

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
  const { source, head, ids, wake } = validatePage(outcome.value, bot, cursor);
  const base = cursor
    ? { source, head, after: cursor.after, ids }
    : { source, head };
  return wake ? { ...base, wake } : base;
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

function mailbox(schema: unknown, dedicated?: string) {
  check(record(schema) && schema.type === "object");
  const { properties, required = [] } = schema;
  check(exact(properties, "operation", "input"));
  check(
    Array.isArray(required) &&
      required.every((k) => k === "operation" || k === "input"),
  );
  const op = properties.operation;
  check(record(op));
  const names = op.enum === undefined ? [op.const] : op.enum;
  check(
    Array.isArray(names) &&
      names.length <= 5 &&
      new Set(names).size === names.length,
  );
  if (dedicated) {
    const operation = dedicated + ".changes";
    check(
      only(names) === operation &&
        (op.const === undefined || op.const === operation),
    );
    return { bot: dedicated, names };
  }
  // Other apps and writes can coexist, but never another mailbox.
  check(
    op.type === "string" &&
      op.const === undefined &&
      record(properties.input) &&
      properties.input.type === "object",
  );
  check(typeof names[0] === "string");
  const bot = names[0].split(".")[0];
  check(/^[a-z][a-z0-9_]{0,23}$/.test(bot) && bot !== "admin");
  const allowed = ["list", "thread", "post", "reply", "changes"].map(
    (k) => bot + "." + k,
  );
  check(names.includes(bot + ".changes") && names.includes(bot + ".thread"));
  const ops = [...names].sort();
  check(ops.every((n) => allowed.includes(n)));
  return { bot, names: ops };
}

// Never hold an arbitrary MCP thing: that can start a program. A dedicated
// review stays local. Explicit session discovery may connect to list tools,
// but only a separately approved request can call the single fixed query.
export async function inboxSource(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  request?: {} | Cursor,
  expectedKey?: string,
  ready?: (shared?: string) => Promise<boolean>,
  attention = false,
): Promise<InboxIdentity & { page?: unknown }> {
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
        const rows = list.list.value.rows.filter((r) => r.from === null);
        const matches = rows.filter((r) => r.name.startsWith("inbox_"));
        const r = only(
          matches.length
            ? matches
            : rows.filter((r) => r.name.toLowerCase() === "executor"),
        );
        check(r.kind === kind && r.kept === null && r.blocked === null);
        check(r.hidden === false && r.available === true && r.letIn === true);
        return r;
      };
      const { thing, name } = local();
      const dedicated = name.startsWith("inbox_") ? name.slice(6) : undefined;
      if (dedicated !== undefined)
        check(/^[a-z][a-z0-9_]{0,23}$/.test(dedicated));
      else check(ready && (request === undefined || expectedKey !== undefined));
      const target = { workspace: session, thing };
      const policy = await ctx.get(ThingBlocks, { thing, kind });
      const shares = await ctx.get(ShareList, target);
      shareWatch = await shares.list.watch(ctx);
      const destination = () => {
        abortSignal.throwIfAborted();
        if (shares.state) check(shares.state.value.kind === "live");
        const { rows } = shares.list.value;
        check(rows.length === (dedicated ? 1 : 2));
        check(rows.some((r) => r.owner === true && r.party.kind === "person"));
        // ShareList contains effective roles only. Even Viewer gives an agent Use.
        if (!dedicated)
          check(
            rows.some(
              (r) => r.party.kind === "agent" && r.party.session === session,
            ),
          );
        const row = local();
        check(list.state.value.kind === "live");
        check(row.thing === thing && row.name === name);
        const { block, runs } = policy.judged.value;
        check(policy.state.value.kind === "live" && block === null);
        check(runs?.kind === "url" && endpoint.test(runs.url));
        return runs.url;
      };
      const url = destination();
      const pin = (...ops: string[]) =>
        fingerprint(session, thing, url, name, ...ops);
      const shared = dedicated ? undefined : pin();
      const fixed = dedicated
        ? { key: pin(dedicated + ".changes"), bot: dedicated }
        : undefined;
      if (fixed && request === undefined && expectedKey === undefined)
        return fixed;
      if (fixed) check(fixed.key === expectedKey);
      let cursor = fixed ? readCursor(request, fixed.bot) : undefined;
      if (ready) check((await ready(shared)) && destination() === url);
      const ref = await ctx.get(McpServerKind.contract, target);
      const identity = () => {
        check(destination() === url && ref.state.value.kind === "live");
        const server = withTicks(ref, "read", "edit", "use");
        check(server);
        check(server.name.value === name);
        const alias = server.alias.value;
        check(
          dedicated ? alias === name : alias === "" || alias === "executor",
        );
        const transport = server.transport.value;
        check(transport?.kind === "http" && transport.url === url);
        check(server.source.value === null && server.signedIn.value === true);
        return server;
      };
      const { status, alias } = identity();
      const approvedAlias = alias.value;
      if (fixed && request === undefined) return fixed;
      if (status.value.kind === "connecting")
        await until(
          status,
          (s) => s.kind !== "connecting" || s.problem !== null,
          ctx,
        );
      const wrapper = () => {
        const server = identity();
        const status = server.status.value;
        if (
          status.kind === "connecting" ||
          (status.kind === "failed" && reconnecting(status.problem))
        )
          throw new TemporaryRead();
        check(status.kind === "connected");
        const names = server.tools.value.map((t) => t.name);
        check(new Set(names).size === names.length);
        check(server.alias.value === approvedAlias && names.includes(tool));
        if (dedicated)
          check(only(names.filter((n) => !builtins.includes(n))) === tool);
        const schemas = server.inputSchemas.value;
        check(exact(schemas, ...names));
        const box = mailbox(schemas[tool], dedicated);
        const who = fixed ?? {
          bot: box.bot,
          key: pin(approvedAlias, ...box.names),
          canReply: box.names.includes(box.bot + ".reply"),
          shared,
        };
        if (expectedKey !== undefined) check(expectedKey === who.key);
        return { server, who };
      };
      if (ready) check(await ready(shared));
      const { server, who } = wrapper();
      if (request === undefined) return who;
      const operation = who.bot + ".changes";
      if (!fixed) cursor = readCursor(request, who.bot);
      const raw = await server
        .call(
          {
            tool,
            arguments: {
              operation,
              input: attention ? { ...cursor, attention: true } : { ...cursor },
            },
          },
          ctx,
        )
        .catch((error: unknown) => {
          if (interrupted(error)) {
            // Don't mask loss of the approved login while a call was in flight.
            wrapper();
            throw new TemporaryRead();
          }
          throw error;
        });
      if (ready) check(await ready(shared));
      wrapper();
      const data = result(raw, who.bot, cursor);
      check(Object.hasOwn(data, "wake") === attention);
      return { ...who, page: data };
    } finally {
      await Promise.all([watch.stop(), shareWatch?.stop()]);
    }
  } catch (error) {
    if (error instanceof TemporaryRead) throw error;
    throw Error("Bot Inbox source unavailable");
  }
}
