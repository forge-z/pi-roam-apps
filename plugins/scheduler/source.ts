import { createHash } from "node:crypto";
import {
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
  type ThingListRow,
  ThingsList,
  ShareList,
  until,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { ThingBlocks } from "@earendil-works/pi-roam/v1/server";

import { validatePage } from "./inbox.ts";
type Cursor = { source: string; after: number };
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, ...keys: string[]): v is Record<string, unknown> =>
  record(v) &&
  Object.keys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
const position = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const stream = (s: unknown, bot: string): s is string =>
  typeof s === "string" &&
  s.length === bot.length + 33 &&
  s.startsWith(`${bot}_`) &&
  /^[0-9a-f]{32}$/.test(s.slice(bot.length + 1));
// Executor's per-app router wraps a single CallOutcome in an execution.
// Neither paused calls nor provider errors authorize a retry or a resume.
function page(value: unknown, bot: string, cursor?: Cursor) {
  if (
    !record(value) ||
    value.status !== "completed" ||
    !Array.isArray(value.unavailableApps) ||
    value.unavailableApps.length
  )
    throw Error();
  const run = value.execution,
    path = `tools["bot-inbox"].${bot}.changes`;
  if (
    !record(run) ||
    run.ok !== true ||
    !Array.isArray(run.toolCalls) ||
    run.toolCalls.length !== 1 ||
    run.toolCalls[0]?.name !== path ||
    run.toolCalls[0]?.outcome !== "success"
  )
    throw Error();
  const outcome = run.value;
  if (
    !exact(outcome, "path", "ok", "value") ||
    outcome.path !== path ||
    outcome.ok !== true
  )
    throw Error();
  const { source, head, ids } = validatePage(outcome.value, bot, cursor);
  return cursor ? { source, head, after: cursor.after, ids } : { source, head };
}

function result(raw: unknown, bot: string, cursor?: Cursor) {
  if (!record(raw) || (raw.isError !== undefined && raw.isError !== false))
    throw Error();
  const { structuredContent, content } = raw;
  const data =
    structuredContent === undefined
      ? undefined
      : page(structuredContent, bot, cursor);
  if (content === undefined || (Array.isArray(content) && !content.length)) {
    if (!data) throw Error();
    return data;
  }
  if (
    !Array.isArray(content) ||
    content.length !== 1 ||
    !exact(content[0], "type", "text") ||
    content[0].type !== "text" ||
    typeof content[0].text !== "string" ||
    content[0].text.length > 4096
  )
    throw Error();
  const parsed = page(JSON.parse(content[0].text), bot, cursor);
  if (data && JSON.stringify(data) !== JSON.stringify(parsed)) throw Error();
  return parsed;
}

function localServer(rows: readonly ThingListRow[]) {
  const matches = rows.filter(
    (r) => r.from === null && r.name.startsWith("inbox_"),
  );
  const r = matches[0];
  if (
    matches.length !== 1 ||
    r.kind !== McpServerKind.name ||
    r.kept !== null ||
    r.blocked !== null ||
    r.hidden !== false ||
    r.available !== true ||
    r.letIn !== true ||
    !/^inbox_[a-z][a-z0-9_]{0,23}$/.test(r.name)
  )
    throw Error();
  return r;
}

function scoped(schema: unknown, operation: string) {
  if (
    !record(schema) ||
    schema.type !== "object" ||
    !exact(schema.properties, "operation", "input") ||
    (schema.required !== undefined &&
      (!Array.isArray(schema.required) ||
        !schema.required.every((k) => k === "operation" || k === "input")))
  )
    return false;
  const op = schema.properties.operation;
  if (!record(op)) return false;
  if (op.enum === undefined) return op.const === operation;
  return (
    (op.const === undefined || op.const === operation) &&
    Array.isArray(op.enum) &&
    op.enum.length === 1 &&
    op.enum[0] === operation
  );
}

// A hold on an MCP thing itself can connect, even to a program. Inspect only
// placement and policy in previews. Require name and explicit alias to match.
export async function inboxSource(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  request?: {} | Cursor,
  expectedKey?: string,
  ready?: () => Promise<boolean>,
): Promise<{ key: string; bot: string; page?: unknown }> {
  try {
    if (ctx.principal?.kind !== "server" || !ctx.abortSignal || !session)
      throw Error();
    const { abortSignal } = ctx;
    abortSignal.throwIfAborted();
    const kind = McpServerKind.name;
    const list = await ctx.get(ThingsList, {
      workspace: session,
      kind,
      from: "here",
    });
    const watch = await list.list.watch(ctx);
    try {
      const { thing, name } = localServer(list.list.value.rows);
      const bot = name.slice(6);
      const operation = `${bot}.changes`;
      const policy = await ctx.get(ThingBlocks, { thing, kind });
      // A dedicated sign-in is for the owner, not the agent's ordinary tool set.
      const shares = await ctx.get(ShareList, { workspace: session, thing });
      async function ownerOnly() {
        const { rows: held } = await until(shares.list, () => true, ctx);
        if (
          held.length !== 1 ||
          !held[0]?.owner ||
          held[0].party.kind !== "person"
        )
          throw Error();
      }
      await ownerOnly();
      const destination = () => {
        abortSignal.throwIfAborted();
        const row = localServer(list.list.value.rows);
        const { block, runs } = policy.judged.value;
        if (
          list.state.value.kind !== "live" ||
          row.thing !== thing ||
          row.name !== name ||
          policy.state.value.kind !== "live" ||
          block !== null ||
          runs?.kind !== "url" ||
          !/^https:\/\/mcp\.executor\.sh\/mcp\?connection=[A-Za-z0-9][A-Za-z0-9_-]{15,63}(?:&tool_mode=per-app)?$/.test(
            runs.url,
          )
        )
          throw Error();
        return runs.url;
      };
      const url = destination();
      const key = createHash("sha256")
        .update(JSON.stringify([session, thing, url, name, operation]))
        .digest("hex");
      if (expectedKey !== undefined && expectedKey !== key) throw Error();
      if (request === undefined && expectedKey === undefined)
        return { key, bot };
      if (key !== expectedKey) throw Error();
      let cursor: Cursor | undefined;
      if (request !== undefined && !exact(request)) {
        if (
          !exact(request, "source", "after") ||
          !stream(request.source, bot) ||
          !position(request.after)
        )
          throw Error();
        cursor = { source: request.source, after: request.after };
      }
      const ref = await ctx.get(McpServerKind.contract, {
        workspace: session,
        thing,
      });
      const server = withTicks(ref, "read", "edit", "use");
      if (!server) throw Error();
      const identity = () => {
        const t = server.transport.value;
        if (
          destination() !== url ||
          ref.state.value.kind !== "live" ||
          !withTicks(ref, "read", "edit", "use") ||
          server.name.value !== name ||
          server.alias.value !== name ||
          t?.kind !== "http" ||
          t.url !== url ||
          server.source.value !== null ||
          server.signedIn.value !== true
        )
          throw Error();
      };
      identity();
      if (request === undefined) return { key, bot }; // Signed-in check before dispatch, never another tools/call.
      if (server.status.value.kind === "connecting")
        await until(
          server.status,
          (s) => s.kind !== "connecting" || s.problem !== null,
          ctx,
        );
      const wrapper = () => {
        identity();
        const tools = server.tools.value;
        // Executor always advertises native discovery and execution tools as
        // well. Only a singleton operation on the Bot Inbox router is callable.
        const builtins = [
          "skills",
          "search",
          "describe",
          "call",
          "execute",
          "resume",
        ];
        const apps = tools.filter((t) => !builtins.includes(t.name));
        const tool = apps[0]?.name;
        const schemas = server.inputSchemas.value;
        if (
          server.status.value.kind !== "connected" ||
          apps.length !== 1 ||
          tool !== "bot_inbox" ||
          !exact(schemas, ...tools.map((t) => t.name)) ||
          !scoped(schemas[tool], operation)
        )
          throw Error();
        return tool;
      };
      await ownerOnly();
      if (ready && !(await ready())) throw Error();
      const tool = wrapper();
      const raw = await server.call(
        { tool, arguments: { operation, input: cursor ? { ...cursor } : {} } },
        ctx,
      );
      await ownerOnly();
      if (wrapper() !== tool) throw Error();
      return { key, bot, page: result(raw, bot, cursor) };
    } finally {
      await watch.stop();
    }
  } catch {
    throw Error("Bot Inbox source unavailable");
  }
}
