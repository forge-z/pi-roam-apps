import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { fauxAssistantMessage as reply } from "@earendil-works/pi-roam/v1/worker";
import { SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { openAgenda } from "../plugins/scheduler/core.ts";
import { launch } from "../plugins/telegram/worker.ts";
import { panel } from "../plugins/telegram/menu.ts";
import { step } from "../plugins/telegram/bridge.ts";
import { taskTick } from "../plugins/telegram/tasks.ts";

function fixture(t) {
  const db = openAgenda(":memory:");
  t.after(() => db.close());
  const c = {
    session: "fixture",
    person: "owner",
    token: "fixture",
    user: "42",
    topic: 3,
  };
  const scope = JSON.stringify([c.session, c.person, c.token, c.user, c.topic]);
  const start = Date.now() + 120000;
  const run = (q, at = start) => db.handle({ scope, ...q }, at);
  run({
    op: "manage",
    input: {
      action: "watch",
      when: "daily 00:00-23:30/30m",
      zone: "UTC",
      runs: 4,
    },
  });
  const [row] = run({ op: "rows" });
  const id = row.id;
  const failure = (at) => {
    run(
      {
        op: "manage",
        input: { action: "create", text: "untrusted-task-fixture", when: "1m" },
      },
      at - 60000,
    );
    const { ticket } = run({ op: "claim" }, at);
    run({ op: "finish", ticket, ok: false }, at);
  };
  let card, update;
  const api = {
    next: async () => update,
    send: async () => {},
    controls: async (text, rows) => {
      card = { text, rows };
      return 7;
    },
  };
  const pi = {
    main: async () => "1",
    taskState: async () => ({ main: "1", idle: false }),
    launch: async () => assert.fail("unexpected launch"),
  };
  const open = async () => {
    await panel(c, pi, api, {}, "detail:" + id, Date.now());
  };
  const click = async (label, from = 42, token) => {
    const data =
      token ?? card.rows.flat().find((b) => b.text === label).callback_data;
    update = {
      update_id: 1,
      callback_query: {
        id: "test",
        data,
        from: { id: from, is_bot: false },
        message: {
          message_id: 7,
          chat: { id: 42, type: "private" },
          message_thread_id: 3,
          date: 1,
        },
      },
    };
    await step(c, { since: 0, offset: 0 }, async () => {}, api, pi);
    return data;
  };
  return {
    open,
    click,
    run,
    pi,
    card: () => card,
    failure,
    when: row.due,
    active: () => !run({ op: "rows" }).find((r) => r.id === id).paused,
  };
}

test("private menu only: foreign, stale and replayed buttons cannot activate", async (t) => {
  const f = fixture(t);
  await f.open();
  assert.match(f.card().text, /4 checks left · at most 3 AI turns/);
  const token = await f.click("Enable delivery watch", 43);
  assert.equal(f.active(), false);
  f.pi.taskState = async () => undefined;
  await f.click("Enable delivery watch");
  assert.equal(f.active(), false);
  f.pi.taskState = async () => ({ main: "1", idle: true });
  await f.open();
  await f.click("", 42, token);
  assert.equal(f.active(), false);
  const used = await f.click("Enable delivery watch");
  assert.equal(f.active(), true);
  await f.open();
  await f.click("Pause");
  assert.equal(f.active(), false);
  await f.click("", 42, used);
  assert.equal(f.active(), false);
});

test(
  "owner approval → empty check → failed delivery → native fresh tool-free turn, no source payload, replay or report context",
  { timeout: 30000 },
  async (t) => {
    const dirs = ["../plugins/telegram/", "./fixtures/mock-tools/"].map((p) =>
      fileURLToPath(new URL(p, import.meta.url)),
    );
    const server = await testServer(
      { plugins: [...dirs, TEST_MODEL_PROVIDER] },
      ctx,
    );
    t.after(() => server.close(ctx));
    const h = await testHarness(server, { plugins: dirs }, ctx);
    t.after(() => h.close(ctx));
    const f = fixture(t);
    await f.open();
    await f.click("Enable delivery watch");
    let seen,
      calls = 0;
    h.respond([
      (c) => {
        seen = c;
        return reply("Manual checks");
      },
    ]);
    f.pi.launch = async (req) => {
      calls++;
      const { lane } = await launch(
        await h.harness(ctx),
        await h.host.registry(SessionSettings, ctx),
        { ...req, main: req.conversation },
        ctx,
      );
      const conv = await (
        await h.harness(ctx)
      ).durable.conversation(conversationId(lane), ctx);
      await conv.waitForIdle(ctx);
      return lane;
    };
    f.pi.inspect = async () => ({ kind: "reply", text: "Manual checks" });
    let at = f.when;
    const sent = [];
    const tick = taskTick(
      f.pi,
      (q) => f.run(q, at),
      async (text) => sent.push(text),
      new AbortController().signal,
    );
    await tick(at);
    assert.equal(calls, 0);
    assert.deepEqual(sent, []);
    f.failure(at + 60000);
    at += 1800000;
    await tick(at);
    await tick(at);
    await tick(at);
    at += 1800000;
    await tick(at);
    assert.equal(calls, 1);
    assert.match(JSON.stringify(seen), /failed/);
    assert.doesNotMatch(JSON.stringify(seen), /untrusted-task-fixture/);
    assert.equal(seen.tools?.length ?? 0, 0);
    assert.deepEqual(sent, ["Delivery diagnostic #1 · Manual checks"]);
    assert.deepEqual(
      f.run({ op: "rows", history: true }).events.map((r) => r.status),
      [
        "no new delivery failures",
        "diagnostic answered",
        "failed",
        "no new delivery failures",
      ],
    );
    assert.deepEqual(
      f.run({ op: "context", main: "1", turn: "test", since: 0, at }, at),
      [],
    );
  },
);

test("lost verification and an ambiguous launch never retry or fall back to main", async (t) => {
  const f = fixture(t);
  await f.open();
  await f.click("Enable delivery watch");
  f.failure(f.when - 30000);
  let verified = false,
    launches = 0,
    main = 0;
  f.pi.launch = async () => {
    launches++;
    throw Error("unknown");
  };
  f.pi.send = async () => {
    main++;
  };
  const tick = taskTick(
    f.pi,
    (q) => f.run(q, f.when),
    async () => {},
    new AbortController().signal,
    () => verified,
  );
  await tick(f.when);
  assert.equal(launches, 0);
  verified = true;
  await Promise.all([tick(f.when), tick(f.when)]);
  await tick(f.when);
  assert.equal(launches, 1);
  assert.equal(main, 0);
  assert.deepEqual(
    f.run({ op: "rows", history: true }).events.map((r) => r.status),
    ["diagnostic unconfirmed", "failed"],
  );
});

test("ordinary AI delivery uncertainty wakes once; diagnostic delivery uncertainty never feeds itself or the next watch", async (t) => {
  const f = fixture(t);
  await f.open();
  await f.click("Enable delivery watch");
  let at = f.when - 90000;
  const run = (q) => f.run(q, at);
  run({
    op: "manage",
    input: { action: "propose", when: "1m", text: "untrusted-task-fixture" },
  });
  const source = run({ op: "rows" }).find((r) => r.mode === "em");
  assert.ok(
    run({
      op: "enableTask",
      id: source.id,
      target: "1",
      snapshot: JSON.stringify(source),
      isolated: true,
    }),
  );
  const launches = [];
  f.pi.launch = async (r) => {
    launches.push(r);
    return r.id;
  };
  f.pi.inspect = async () => ({
    kind: "reply",
    text: "untrusted-report-fixture",
  });
  const tick = taskTick(
    f.pi,
    run,
    async () => {
      throw Error("synthetic delivery error");
    },
    new AbortController().signal,
  );
  at += 60000;
  await tick(at);
  await tick(at);
  at = f.when;
  await tick(at);
  await tick(at);
  at += 1800000;
  await tick(at);
  assert.equal(launches.length, 2);
  assert.match(launches[1].text, /delivery uncertain/);
  assert.doesNotMatch(launches[1].text, /untrusted/);
  assert.deepEqual(
    run({ op: "rows", history: true }).events.map((r) => r.status),
    [
      "no new delivery failures",
      "diagnostic delivery uncertain",
      "delivery uncertain",
    ],
  );
});
