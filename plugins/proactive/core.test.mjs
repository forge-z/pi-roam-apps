import test from "node:test";
import assert from "node:assert/strict";
import { empty, view, observe, claim, change, hour, day } from "./core.ts";
import { store } from "./store.ts";
const now = Date.parse("2030-01-01T12:00:00Z");
const follow = {
  action: "add",
  topic: "reply",
  title: "Sample",
  due: "2030-01-02T09:00",
};
test("off, stale writes, bounded titles, one count per item, grouped claims and snooze", () => {
  assert.equal(view(undefined, null, now).enabled, false);
  const d = empty();
  const act = (c) => change(d, { revision: d.revision, ...c }, null, now);
  assert.ok(act({ ...follow, revision: 0 }));
  assert.ok(act({ ...follow, due: "2029-01-01T11:00" }));
  assert.ok(act({ ...follow, title: "password=fixture" }));
  assert.equal(act(follow), "");
  assert.ok(act({ ...follow, title: "SAMPLE" }));
  assert.equal(act({ ...follow, title: "Other" }), "");
  assert.equal(claim(d, null, "pin", now), 0);
  assert.ok(act({ action: "alertsOn" }));
  d.pin = "pin";
  assert.equal(claim(d, null, "wrong", now), 0);
  assert.equal(claim(d, null, "pin", now - 1), 0);
  assert.equal(claim(d, null, "pin", now), 2);
  assert.equal(claim(d, null, "pin", now + day), 0);
  act({ action: "snooze", id: d.items[0].id });
  assert.equal(claim(d, null, "pin", now + hour), 0);
  assert.equal(claim(d, null, "pin", now + 4 * hour), 1);
  act({ action: "done", id: d.items[0].id });
  assert.equal(d.items.length, 1);
});
test("blocked, snoozed, stale source, fresh revision, completion, quiet hours and pause", () => {
  const d = empty();
  d.pin = "target";
  d.tasks = true;
  const task = { key: "first", blocked: false, title: "Goal" };
  observe(d, task, now);
  assert.equal(view(d, task, now).items.length, 0);
  assert.equal(view(d, task, now + day).items.length, 1);
  task.blocked = true;
  task.key = "next";
  observe(d, task, now);
  assert.equal(view(d, task, now).items[0].kind, "blocked");
  assert.equal(claim(d, task, "target", now + 12 * hour), 0);
  d.paused = true;
  assert.equal(claim(d, task, "target", now), 0);
  d.paused = false;
  change(
    d,
    { revision: d.revision, action: "dismiss", id: "task:next" },
    task,
    now,
  );
  observe(d, undefined, now);
  assert.equal(claim(d, task, "target", now), 0);
  observe(d, null, now);
  assert.equal(d.seen, undefined);
});
test("store separates people and sessions; clearing removes review", () => {
  const db = store(":memory:");
  try {
    const d = empty();
    db.put("a", "one", d);
    assert.deepEqual(db.get("a", "one"), d);
    assert.equal(db.get("b", "one"), undefined);
    assert.equal(db.get("a", "two"), undefined);
    assert.equal(db.enabled().length, 0);
    d.tasks = true;
    db.put("a", "one", d);
    assert.equal(db.enabled().length, 1);
    db.clear("a", "one");
    assert.equal(db.get("a", "one"), undefined);
  } finally {
    db.close();
  }
});
test("recheck before a notification: superseded tasks, late correction and revoked pin", () => {
  const d = empty();
  d.tasks = true;
  d.pin = "original";
  const t = { key: "v1", blocked: true, title: "Example" };
  observe(d, t, now);
  assert.equal(claim(structuredClone(d), t, d.pin, now), 1);
  observe(d, null, now);
  assert.equal(claim(d, t, d.pin, now), 0);
  observe(d, t, now);
  assert.equal(claim(d, t, "replacement", now), 0);
  change(d, { revision: d.revision, action: "alertsOff" }, t, now);
  assert.equal(claim(d, t, "original", now), 0);
});
