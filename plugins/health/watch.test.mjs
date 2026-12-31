import test from "node:test";
import assert from "node:assert/strict";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { delayed, intervalMs } from "./core.ts";
import { watches, timeoutMs, watchLimit } from "./watch.ts";

const target = (index = 0) => ({
  session: ids.session(`session-${index}`),
  agent: ids.thing(`agent-${index}`),
  owner: ids.person("owner"),
});
const result = (head, events = [], agent = target().agent, main = "main") => ({
  cursor: { head, agent, main },
  batch: { events, now: Date.now(), skipped: 0, gap: false },
});
const event = (failed = true) => ({ source: "read", at: Date.now(), failed });
const settle = () => new Promise((resolve) => setImmediate(resolve));
function fixture(t, scan) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
  const calls = [];
  const runs = [];
  const store = watches(async (bound, signal, revoke, poll) => {
    runs.push({ signal, revoke });
    await poll(async (before) => {
      calls.push(before?.head);
      return scan(calls.length, bound);
    });
  });
  t.after(() => store.close());
  return {
    calls,
    runs,
    store,
    control: (action = "status", bound = target(), caller) =>
      store.control(bound, action, caller),
    tick: async (ms = intervalMs) => {
      t.mock.timers.tick(ms);
      await settle();
    },
  };
}

test("off has no timer; one baseline and one loop despite duplicate starts and reads; stop cancels it", async (t) => {
  const { calls, control, runs, tick } = fixture(t, (n) =>
    result(n, n === 1 ? [] : [event(n < 4)]),
  );
  assert.equal((await control()).state, "off");
  await tick();
  assert.deepEqual(calls, []);
  const start = control("start");
  assert.equal((await control("start")).state, "starting");
  const initial = await start;
  assert.equal(initial.data.observed, 0);
  await tick();
  assert.equal((await control("start")).data.signals.read.state, "error");
  await tick();
  await tick();
  const snapshot = await control();
  assert.deepEqual(
    snapshot.data.history.map((e) => e.state),
    ["recovered", "incident"],
  );
  assert.deepEqual(calls, [undefined, 1, 2, 3]);
  assert.equal(runs.length, 1);
  assert.equal((await control("stop")).state, "off");
  assert.equal(runs[0].signal.aborted, true);
  await tick();
  assert.equal(calls.length, 4);
  assert.equal((await control()).data, undefined);
});

test("bounded independent sessions; close aborts all and never auto-resumes", async (t) => {
  const { calls, control, runs, tick, store } = fixture(t, (n, bound) =>
    result(n, [], bound.agent),
  );
  for (let i = 0; i < watchLimit; i++)
    assert.equal((await control("start", target(i))).state, "running");
  assert.equal((await control("start", target(watchLimit))).state, "full");
  assert.equal(calls.length, watchLimit);
  await control("stop");
  assert.equal((await control("start", target(watchLimit))).state, "running");
  store.close();
  assert.ok(runs.every((r) => r.signal.aborted));
  await tick();
  assert.equal(calls.length, watchLimit + 1);
  await assert.rejects(control("start"));
});

test("failed or cancelled startup, timeout, and an in-flight revocation clear the old generation", async (t) => {
  const late = Promise.withResolvers();
  const { control, tick, calls, runs } = fixture(t, (n) =>
    n === 3 || n === 5 ? result(n) : late.promise,
  );
  const caller = new AbortController();
  const cancelled = control("start", target(), caller.signal);
  caller.abort();
  await assert.rejects(cancelled);
  const timed = assert.rejects(control("start"));
  await tick(timeoutMs);
  await timed;
  await control("start");
  await tick();
  await tick(timeoutMs - 1);
  assert.equal(calls.length, 4);
  runs[2].revoke();
  assert.equal((await control()).state, "off");
  await control("start");
  late.resolve(result(100, [event(), event()]));
  await settle();
  assert.equal((await control()).data.observed, 0);
  await tick();
  assert.equal(calls.at(-1), 5);
});

test("worker errors, conversation and agent changes fail closed, without retries", async (t) => {
  const { control, tick, calls } = fixture(t, (n) => {
    if (n === 2) throw Error("Unavailable");
    if (n === 4) return result(n, [], target().agent, "another");
    if (n === 6) return result(n, [], target(1).agent);
    return result(n);
  });
  for (let i = 0; i < 3; i++) {
    await control("start");
    await tick();
    assert.equal((await control()).state, "off");
    await tick();
    assert.equal(calls.length, (i + 1) * 2);
  }
  await control("start");
  const otherOwner = { ...target(), owner: ids.person("another") };
  assert.equal((await control("status", otherOwner)).state, "off");
  assert.equal((await control()).state, "off");
});

test("late wake: cached reads don't renew liveness; reset the cursor and never infer recovery across a gap", async (t) => {
  const { calls, control, tick } = fixture(t, (n) =>
    result(n, n === 2 ? [event(), event()] : []),
  );
  await control("start");
  await tick();
  const last = (await control()).data.now;
  assert.equal(delayed(last, last - 1), true);
  assert.equal(delayed(last, last + 2 * intervalMs), false);
  t.mock.timers.setTime(last + 2 * intervalMs + 1);
  const stale = await control();
  assert.ok(delayed(stale.data.now, stale.now));
  await tick(0);
  const { data } = await control();
  assert.deepEqual(calls, [undefined, 1, undefined]);
  assert.deepEqual(data.signals, {});
  assert.equal(data.gaps, 1);
  assert.deepEqual(
    data.history.map((e) => e.state),
    ["incident"],
  );
});
