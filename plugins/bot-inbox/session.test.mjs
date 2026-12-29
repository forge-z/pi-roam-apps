import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import {
  BACKGROUND_CONTEXT as ctx,
  constant,
  defineFacet,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { McpServerKind, McpServerInput } from "@earendil-works/pi-roam/v1/mcp";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { kindServer } from "@earendil-works/pi-roam/v1/testing";
import { inboxWatch } from "./inbox.ts";
import { inboxSource } from "./source.ts";

const url = "https://mcp.executor.sh/mcp?connection=synthetic0000000";
const transport = { kind: "http", url };
const operation = "box.changes";
const path = `tools["bot-inbox"].${operation}`;
const source = "box_" + "a".repeat(32);

function executor(ops, calls) {
  const properties = {
    operation: { type: "string", enum: ops },
    input: { type: "object" },
  };
  const tool = (name) => ({ name, title: "", description: "" });
  const bot_inbox = { type: "object", properties };
  const runs = {
    prepared: McpServerInput,
    prepare: async (input) => input,
    runsOf: () => ({ kind: "url", url }),
    recover: async () => {},
  };
  return defineFacet((host) => {
    thingServer(host, McpServerKind, {
      policy: { restrict: { runs } },
      implement: () => ({
        alias: () => constant(""),
        transport: () => constant(transport),
        source: () => constant(null),
        signedIn: () => constant(true),
        status: () => constant({ kind: "connected" }),
        tools: () => constant([tool("other_app"), tool("bot_inbox")]),
        inputSchemas: () => constant({ other_app: {}, bot_inbox }),
        outputSchemas: () => constant({}),
        instructions: () => constant(""),
        async call(args) {
          calls.push(args);
          const value = { source, head: 3 };
          if (args.arguments.input.after !== undefined)
            Object.assign(value, { after: 3, ids: [] });
          const execution = {
            ok: true,
            value: { path, ok: true, value },
            toolCalls: [{ name: path, outcome: "success" }],
          };
          const status = "completed";
          return {
            structuredContent: { status, unavailableApps: [], execution },
          };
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
}

test("private session Executor: owner review lists only, approval pins one mailbox", async (t) => {
  const calls = [];
  const ops = ["box.thread", operation, "box.reply", "box.list", "box.post"];
  const server = executor(ops, calls);
  const plugin = { name: "pi.mcp", root: import.meta.dirname, server };
  const world = await kindServer(plugin, McpServerKind, ctx);
  t.after(() => world.close());
  const session = await world.workspace("fixture");
  const thing = await world.thingIn(session, "executor", { transport });
  const agent = { kind: "agent", session };
  const target = "0".repeat(64);
  const link = { session, owner: "owner", target, main: async () => "main" };
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  let now = Date.UTC(2032, 0, 1, 12);
  const probe = ({ session }, q, signal, ...args) =>
    world.host.root(
      (root) => inboxSource(session, root, q, ...args),
      withAbortSignal(signal, ctx),
    );
  const watch = inboxWatch(db, probe, () => now);
  const review = () => watch.review(link);

  assert.equal((await review()).token, undefined);
  await world.role(session, session, agent, "viewer");
  ops[2] = "other.reply";
  assert.equal((await review()).token, undefined);
  ops[2] = "box.reply";

  const stale = await review();
  assert.ok(stale.token);
  ops.pop();
  assert.doesNotMatch(
    await watch.change(link, stale.token, "notice"),
    /enabled/,
  );
  ops.push("box.post");
  const { token, text } = await review();
  assert.match(text, /box\.changes.*existing Executor/);
  assert.deepEqual(calls, []);
  assert.match(await watch.change(link, token, "notice"), /enabled/);
  const read = (input) => ({
    tool: "bot_inbox",
    arguments: { operation, input },
  });
  assert.deepEqual(calls, [read({})]);
  ops.reverse(); // A listing order change is not a new grant.
  now += 60000;
  assert.equal(await watch.dispatchCheck(link), undefined);
  assert.deepEqual(calls, [read({}), read({ source, after: 3 })]);

  const other = await world.workspace("other");
  await world.role(session, thing, { kind: "agent", session: other }, "viewer");
  now += 60000;
  assert.equal(await watch.dispatchCheck(link), undefined);
  assert.equal((await review()).token, undefined);
  assert.equal(calls.length, 2);
});
