import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKGROUND_CONTEXT,
  constant,
  defineFacet,
  ThingsList,
  ShareList,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind, McpServerInput } from "@earendil-works/pi-roam/v1/mcp";
import {
  McpConnectionClosedError,
  McpHttpError,
  McpSessionExpiredError,
  McpTimeoutError,
  ThingBlocks,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { kindServer } from "@earendil-works/pi-roam/v1/testing";

import { DatabaseSync } from "node:sqlite";
import { inboxWatch, TemporaryRead } from "./inbox.ts";
import { inboxSource } from "./source.ts";
const alias = "inbox_demo";
const source = `demo_${"a".repeat(32)}`;
const baseline = { source, head: 4 };
const op = "demo.changes";
const path = `tools["bot-inbox"].${op}`;
const ok = (value) => ({
  status: "completed",
  execution: {
    ok: true,
    value: { path, ok: true, value },
    toolCalls: [{ name: path, outcome: "success", durationMs: 1 }],
  },
  unavailableApps: [],
});
const url = "https://mcp.executor.sh/mcp?connection=abcdef1234567890";
const transport = { kind: "http", url };
const schema = {
  type: "object",
  properties: { operation: { enum: [op] }, input: { type: "object" } },
  // Both properties are optional: an empty router call would list tools.
};
const state = {
  alias,
  transport,
  source: null,
  signedIn: true,
  status: { kind: "connected" },
  tools: [{ name: "bot_inbox", title: "", description: "" }],
  inputSchemas: { bot_inbox: schema },
  outputSchemas: {},
  instructions: "",
};

// Real Things admission and public MCP contract; no MCP implementation or network.
test("Pi 1.12 server root can read the server and call its wrapper", async () => {
  const ctx = withAbortSignal(AbortSignal.timeout(5000), BACKGROUND_CONTEXT);
  let fault;
  const server = defineFacet((host) => {
    thingServer(host, McpServerKind, {
      policy: {
        restrict: {
          runs: {
            prepared: McpServerInput,
            prepare: async (input) => input,
            runsOf: ({ transport }) => ({ kind: "url", url: transport.url }),
            recover: async () => {},
          },
        },
      },
      implement: () => ({
        ...Object.fromEntries(
          Object.entries(state).map(([k, v]) => [k, () => constant(v)]),
        ),
        call: async (args) => {
          assert.deepEqual(args, {
            tool: "bot_inbox",
            arguments: { operation: op, input: {} },
          });
          if (fault) throw fault;
          return { structuredContent: ok(baseline) };
        },
        setTransport: assert.fail,
        setAlias: assert.fail,
        reconnect: assert.fail,
        startSignIn: assert.fail,
        signIn: assert.fail,
        signOut: assert.fail,
      }),
    });
  });
  const world = await kindServer(
    { name: "pi.mcp", root: import.meta.dirname, server },
    McpServerKind,
    ctx,
  );
  try {
    const workspace = await world.workspace("synthetic");
    await world.thingIn(workspace, alias, { transport });
    await world.host.root(async (root) => {
      const preview = await inboxSource(workspace, root);
      assert.deepEqual(await inboxSource(workspace, root, {}, preview.key), {
        ...preview,
        page: baseline,
      });
      for (fault of [
        new McpConnectionClosedError(),
        new McpTimeoutError(1200),
        new McpSessionExpiredError(),
        ...[408, 502, 503, 504].map(
          (status) => new McpHttpError(status, "fixture"),
        ),
      ]) {
        await assert.rejects(
          inboxSource(workspace, root, {}, preview.key),
          TemporaryRead,
        );
      }
      for (fault of [
        new Error("HTTP 503"),
        ...[401, 403, 404, 429].map(
          (status) => new McpHttpError(status, "fixture"),
        ),
      ]) {
        await assert.rejects(
          inboxSource(workspace, root, {}, preview.key),
          denied,
        );
      }
    }, ctx);
  } finally {
    await world.close();
  }
});

const session = "synthetic";
const uuid = "01234567-89ab-4cde-abcd-0123456789ab";
const cursor = { source, after: 4 };
const changes = { ...cursor, head: 6, ids: [`t_${uuid}`, `r_${uuid}_2`] };
const denied = { message: "Bot Inbox source unavailable" };
function fake() {
  const controller = new AbortController();
  const live = { value: { kind: "live" } };
  const row = {
    name: alias,
    thing: "local",
    kind: McpServerKind.name,
    from: null,
    blocked: null,
    kept: null,
    available: true,
    letIn: true,
    hidden: false,
  };
  const policy = { block: null, runs: { kind: "url", url } };
  const calls = [];
  const servers = [];
  const rows = [row],
    shares = [{ party: { kind: "person" }, owner: true, role: "admin" }];
  const ref = {
    ...Object.fromEntries(
      Object.entries(structuredClone({ ...state, name: alias })).map(
        ([k, value]) => [k, { value }],
      ),
    ),
    granted: new Set(["read", "edit", "use"]),
    state: live,
    async call(args, ctx) {
      calls.push(args);
      assert.equal(ctx, root);
      return { content: [{ type: "text", text: JSON.stringify(ok(changes)) }] };
    },
  };
  const root = {
    principal: { kind: "server" },
    abortSignal: controller.signal,
    async get(kind, params) {
      if (kind === ThingsList) {
        assert.deepEqual(params, {
          workspace: session,
          kind: McpServerKind.name,
          from: "here",
        });
        return {
          state: live,
          list: {
            value: { rows },
            watch: async () => ({ stop: async () => {} }),
          },
        };
      }
      if (kind === ShareList) return { list: constant({ rows: shares }) };
      if (kind === ThingBlocks)
        return { state: live, judged: { value: policy } };
      assert.equal(kind, McpServerKind.contract);
      servers.push(params);
      return ref;
    },
  };
  return {
    controller,
    root,
    row,
    rows,
    ref,
    policy,
    calls,
    shares,
    servers,
    read: async (request, key) =>
      inboxSource(
        session,
        root,
        request,
        key ??
          (request === undefined
            ? undefined
            : (await inboxSource(session, root)).key),
      ),
  };
}

test("local preview; one exact call with a cursor; no fallback or retry", async () => {
  const f = fake();
  const preview = await f.read();
  assert.match(preview.key, /^[0-9a-f]{64}$/);
  assert.equal(preview.bot, "demo");
  assert.deepEqual(f.servers, []);
  assert.deepEqual(await f.read(cursor, preview.key), {
    ...preview,
    page: changes,
  });
  assert.deepEqual(f.servers, [{ workspace: session, thing: "local" }]);
  assert.deepEqual(f.calls, [
    { tool: "bot_inbox", arguments: { operation: op, input: cursor } },
  ]);
  f.ref.call = async () => {
    f.calls.push(null);
    throw Error("private");
  };
  await assert.rejects(f.read(cursor), denied);
  assert.equal(f.calls.length, 2);
});

test("no hold on an unapproved destination, ambiguous session or invalid request", async () => {
  for (const change of [
    (f) => (f.root.principal.kind = "worker"),
    (f) => (f.row.from = "parent"),
    (f) => (f.row.blocked = {}),
    (f) => (f.row.hidden = true),
    (f) => (f.row.available = false),
    (f) => (f.row.letIn = false),
    (f) => f.rows.push({ ...f.row }),
    (f) => (f.row.name = "inbox_1"),
    (f) => f.controller.abort(),
    (f) => (f.row.thing = "replacement"),
    (f) => (f.policy.runs.kind = "command"),
    (f) => (f.policy.block = {}),
    ...[
      url + "&extra=1",
      url + "#frag",
      url.replace("mcp.executor.sh", "mcp.executor.sh.invalid"),
      url.replace("https:", "http:"),
      url.replace("connection=", "scope="),
      url + "2",
    ].map((u) => (f) => (f.policy.runs.url = u)),
  ]) {
    const f = fake();
    const { key } = await f.read();
    change(f);
    await assert.rejects(f.read(cursor, key), denied);
    assert.equal(f.servers.length, 0);
  }
  for (const input of [
    [],
    null,
    { source },
    { ...cursor, after: -1 },
    { ...cursor, source: "other_" + source },
    { ...cursor, body: "extra" },
  ]) {
    const f = fake();
    await assert.rejects(f.read(input), denied);
    assert.equal(f.servers.length, 0);
  }
});

test("require explicit alias, dedicated sign-in, one scoped wrapper and unchanged access after call", async () => {
  for (const change of [
    (f) => (f.ref.alias.value = ""),
    (f) => (f.ref.source.value = {}),
    (f) => (f.ref.signedIn.value = false),
    (f) => f.ref.granted.delete("use"),
    (f) => (f.ref.transport.value.url += "2"),
    (f) => (f.ref.status.value.kind = "failed"),
    (f) => f.ref.tools.value.push({ name: "other" }),
    (f) => (f.ref.tools.value[0].name = "call"),
    (f) =>
      f.ref.inputSchemas.value.bot_inbox.properties.operation.enum.push(
        "demo.write",
      ),
    (f) => (f.ref.inputSchemas.value.bot_inbox.required = ["other"]),
    (f) => f.shares.push({ party: { kind: "agent" }, role: "viewer" }),
    (f) => (f.ref.inputSchemas.value.bot_inbox.properties.operation = {}),
  ]) {
    const f = fake();
    change(f);
    await assert.rejects(f.read(cursor), denied);
    assert.equal(f.calls.length, 0);
    const g = fake();
    const call = g.ref.call;
    g.ref.call = async (...args) => {
      change(g);
      return call(...args);
    };
    await assert.rejects(g.read(cursor), denied);
    assert.equal(g.calls.length, 1);
  }
});

test("reject errors, conflicting data, gaps, malformed IDs and unexpected content", async () => {
  const raw = (structuredContent) => ({ structuredContent });
  for (const value of [
    { isError: true, ...raw(ok(changes)) },
    raw({ ...ok(changes), status: "approval-required" }),
    raw({ ...ok(changes), execution: { ...ok(changes).execution, ok: false } }),
    raw({
      ...ok(changes),
      execution: { ...ok(changes).execution, toolCalls: [] },
    }),
    raw({
      ...ok(changes),
      execution: {
        ...ok(changes).execution,
        value: { ...ok(changes).execution.value, path: "wrong" },
      },
    }),
    {
      content: [
        { type: "text", text: " ".repeat(4096) + JSON.stringify(ok(changes)) },
      ],
    },
    {
      ...raw(ok(changes)),
      content: [
        {
          type: "text",
          text: JSON.stringify(ok({ ...cursor, head: 4, ids: [] })),
        },
      ],
    },
    ...[
      { body: "extra" },
      { after: 1 },
      { head: 3 },
      { head: 7 },
      { head: 1e20 },
      { source: `demo_${"b".repeat(32)}` },
      ...[
        `t_${uuid.toUpperCase()}`,
        `t_${uuid}_1`,
        `r_${uuid}`,
        `r_${uuid}_01`,
        `r_${uuid}_0`,
        `r_${uuid}_9007199254740992`,
        `r_${uuid}_1\n`,
        `t_${uuid}`,
      ].map((id) => ({ ids: [changes.ids[0], id] })),
    ].map((p) => raw(ok({ ...changes, ...p }))),
  ]) {
    const f = fake();
    f.ref.call = async () => value;
    await assert.rejects(f.read(cursor), denied);
  }
});

test("baseline excludes IDs; accept exactly the next 16 of a longer stream", async () => {
  const f = fake();
  f.ref.tools.value.unshift(
    ...["skills", "describe", "search", "execute", "resume", "call"].map(
      (name) => ({ name }),
    ),
  );
  f.ref.inputSchemas.value = {
    ...Object.fromEntries(f.ref.tools.value.map((t) => [t.name, {}])),
    bot_inbox: {
      ...schema,
      properties: { operation: { const: op }, input: { type: "object" } },
    },
  };
  const next = {
    ...cursor,
    head: 100,
    ids: Array.from({ length: 16 }, (_, i) => `r_${uuid}_${i + 1}`),
  };
  f.ref.call = async () => ({ structuredContent: ok(next) });
  await assert.rejects(f.read({}), denied);
  assert.deepEqual((await f.read(cursor)).page, next);
  next.ids.push(`r_${uuid}_17`);
  await assert.rejects(f.read(cursor), denied);
  f.policy.runs.url = url.split("=")[0] + "=default";
  await assert.rejects(f.read(), denied);
});

test("a scoped per-app address still needs a current grant immediately before the read", async () => {
  const f = fake();
  f.policy.runs.url += "&tool_mode=per-app";
  f.ref.transport.value.url = f.policy.runs.url;
  const { key } = await f.read();
  await assert.rejects(inboxSource(session, f.root, cursor), denied);
  await assert.rejects(
    inboxSource(session, f.root, cursor, key, async () => false),
    denied,
  );
  assert.equal(f.calls.length, 0);
  assert.deepEqual(
    (await inboxSource(session, f.root, cursor, key, async () => true)).page,
    changes,
  );
  assert.equal(f.calls.length, 1);
  f.ref.signedIn.value = false;
  await assert.rejects(inboxSource(session, f.root, undefined, key), denied);
  assert.equal(f.calls.length, 1);
});

test("only known network errors defer a read; no retry inside the source", async () => {
  const f = fake();
  let calls = 0;
  f.ref.call = async () => {
    calls++;
    throw new TypeError("fetch failed", {
      cause: Object.assign(Error(), { code: "ECONNRESET" }),
    });
  };
  await assert.rejects(f.read(cursor), TemporaryRead);
  assert.equal(calls, 1);
  f.ref.call = async () => {
    throw Object.assign(Error(), { code: 403 });
  };
  await assert.rejects(f.read(cursor), denied);
});

test("selective reads require an ordered subset, exact transport agreement and no extra operations", async () => {
  const f = fake(),
    key = (await f.read()).key;
  const read = (q) => inboxSource(session, f.root, q, key, undefined, true);
  let value = { ...baseline, wake: [] };
  f.ref.call = async ({ tool, arguments: args }) => {
    assert.equal(tool, "bot_inbox");
    assert.equal(args.operation, op);
    assert.equal(args.input.attention, true);
    return { structuredContent: ok(value) };
  };
  assert.deepEqual((await read({})).page, value);
  const [one, two] = changes.ids;
  value = { ...changes, wake: [one] };
  assert.deepEqual((await read(cursor)).page, value);
  await assert.rejects(f.read(cursor), denied);
  for (const wake of [[one, one], [two, one], ["foreign"], null, {}, "text"]) {
    value = { ...changes, wake };
    await assert.rejects(read(cursor), denied);
  }
  value = changes;
  await assert.rejects(read(cursor), denied);
});

test("MCP reconnecting: use native categories, not arbitrary provider text", async () => {
  const f = fake();
  const read = (key, params = []) => {
    f.ref.status.value = {
      kind: "failed",
      problem: {
        message: { namespace: "pi.mcp", key, params },
        details: "HTTP 503",
      },
    };
    return f.read(cursor);
  };
  await assert.rejects(read("httpStatus", [503]), TemporaryRead);
  await assert.rejects(read("closed"), TemporaryRead);
  await assert.rejects(read("timedOut"), TemporaryRead);
  await assert.rejects(read("httpStatus", [403]), denied);
  await assert.rejects(read("serverError"), denied);
  assert.equal(f.calls.length, 0);
  f.ref.status.value = { kind: "connected" };
  f.ref.call = async () => {
    f.ref.signedIn.value = false;
    throw new McpHttpError(503, "fixture");
  };
  await assert.rejects(f.read(cursor), denied);
});

test("a gateway interruption leaves the same watch and cursor for the next slot only", async (t) => {
  const f = fake(),
    db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let at = Date.UTC(2031, 0, 1),
    calls = 0;
  const link = {
    session,
    owner: "owner",
    target: "f".repeat(64),
    main: async () => "main",
  };
  const watch = inboxWatch(
    db,
    (_, request, signal, key, ready) =>
      inboxSource(session, f.root, request, key, ready),
    () => at,
  );
  f.ref.call = async ({ arguments: { input } }) => {
    calls++;
    if (calls === 1) return { structuredContent: ok(baseline) };
    assert.deepEqual(input, cursor);
    if (calls === 2) throw new McpHttpError(503, "temporary");
    return { structuredContent: ok(changes) };
  };
  const { token } = await watch.review(link);
  assert.match(await watch.change(link, token, "notice"), /enabled/);
  const state = () => ({
    ...db
      .prepare("SELECT grant,pin,expires,budget,cursor,failed FROM inbox_watch")
      .get(),
  });
  const before = state();
  at += 60000;
  assert.equal(await watch.dispatchCheck(link), undefined);
  assert.equal(await watch.dispatchCheck(link), undefined);
  assert.deepEqual(state(), before);
  assert.equal(calls, 2);
  at += 15000;
  const hit = await watch.dispatchCheck(link);
  assert.deepEqual(hit.ids, changes.ids);
  assert.ok(await hit.current(true));
  assert.ok(hit.claim());
  hit.ack();
  assert.deepEqual(state(), { ...before, budget: 929, cursor: 6 });
  assert.equal(calls, 3);
  assert.equal(hit.claim(), false);
});
