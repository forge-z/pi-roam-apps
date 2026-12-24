import test from "node:test";
import assert from "node:assert/strict";
import { taskTick } from "./tasks.ts";
for (const kind of ["reply", "skip", "timeout", "abort", "send error"])
  test("AI task: " + kind, async () => {
    const sent = [],
      received = [],
      history = [];
    const controller = new AbortController();
    let idle = false,
      claimed = false;
    const tick = taskTick(
      {
        taskState: async () => ({ main: "test", idle }),
        send: async (r) => {
          sent.push(r);
          if (kind === "send error") throw Error();
        },
        inspect: async (r) => {
          assert.equal(r.tag, sent[0].tag);
          if (kind === "timeout") return { kind: "wait" };
          return { kind, text: kind === "reply" ? "Summary" : "unrelated" };
        },
      },
      (q) => {
        if (q.op === "due") return !claimed;
        if (q.op === "claimTask") {
          claimed = true;
          return { id: 1, ticket: 2, prompt: "Read" };
        }
        if (q.op === "finish") {
          history.push(q.status);
          return true;
        }
      },
      async (text) => received.push(text),
      controller.signal,
    );
    await tick(1);
    assert.equal(sent.length, 0);
    idle = true;
    await tick(2);
    assert.equal(sent.length, 1);
    if (kind === "abort") controller.abort();
    if (kind === "timeout") {
      await tick(2 + 15 * 60_000);
      await tick(2 + 30 * 60_000 - 1);
      assert.deepEqual(history, []);
      assert.deepEqual(received, []);
      await tick(2 + 30 * 60_000);
      assert.deepEqual(history, ["unconfirmed"]);
      assert.match(received[0], /after 30 minutes/);
      assert.match(received[0], /^AI task #1 · /);
    } else await tick(kind === "reply" ? 2 + 25 * 60_000 : 3);
    await tick(2 + 31 * 60_000);
    assert.equal(sent.length, 1);
    assert.equal(received.length, kind === "abort" ? 0 : 1);
    assert.doesNotMatch(received.join(), /unrelated/);
    if (kind === "reply") {
      assert.equal(received[0], "Summary");
      assert.deepEqual(history, ["answered"]);
    }
  });
import { channel } from "node:diagnostics_channel";
import { panel } from "./menu.ts";
test("review binds approval to the exact proposal, current main and a one-use button", async (t) => {
  const c = {
    session: "fixture",
    person: "owner",
    user: "synthetic",
    token: "fixture",
  };
  const bus = channel("forge.scheduler.telegram.v1");
  const item = {
    id: 1,
    body: "Summarize",
    due: Date.now() + 60000,
    zone: "UTC",
    clock: "",
    mode: "em",
    paused: 1,
    remaining: 1,
  };
  let approvals = 0,
    main = "original",
    token;
  const handler = (q) => {
    if (q.op === "rows") q.result = [item];
    if (q.op === "enableTask") {
      assert.equal(q.target, "original");
      assert.equal(q.snapshot, JSON.stringify(item));
      approvals++;
      q.result = true;
    }
  };
  bus.subscribe(handler);
  t.after(() => bus.unsubscribe(handler));
  const api = {
    controls: async (text, rows) => {
      token = rows
        .flat()
        .find((b) => b.text === "Enable AI task")?.callback_data;
      return 1;
    },
    send: async () => {},
  };
  const pi = {
    main: async () => main,
    taskState: async () => ({ main, idle: true }),
  };
  const review = () => panel(c, pi, api, {}, "detail:1", 10);
  const enable = (key) => panel(c, pi, api, {}, key, 11, 1);
  await review();
  item.remaining = 2;
  await enable(token);
  await review();
  main = "different";
  await enable(token);
  assert.equal(approvals, 0);
  main = "original";
  await review();
  const key = token;
  await enable(key);
  await enable(key);
  assert.equal(approvals, 1);
});
