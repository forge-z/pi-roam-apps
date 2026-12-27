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

test("review windows and legacy records keep the original lead and no extra alert", () => {
  for (const lead of ["0", "4", "24", "48", undefined]) {
    const d = empty();
    d.pin = "pair";
    assert.equal(
      change(
        d,
        { ...follow, due: "2030-01-03T14:00", lead, revision: d.revision },
        null,
        now,
      ),
      "",
    );
    if (!lead) {
      delete d.items[0].lead;
      delete d.items[0].overdueAlert;
    }
    const start = now + 2 * day + 5 * hour - Number(lead ?? 24) * hour;
    assert.equal(view(d, null, start - 1).items[0].ready, false);
    assert.equal(view(d, null, start).items[0].ready, true);
    assert.equal(claim(d, null, d.pin, start), 1);
    assert.equal(claim(d, null, d.pin, now + 3 * day), 0);
  }
});
test("extra alert requires a paired opt-in, respects spacing and persists one claim across reloads", () => {
  const d = empty();
  const add = (lead) =>
    change(
      d,
      { ...follow, lead, overdueAlert: true, revision: d.revision },
      null,
      now,
    );
  assert.ok(add("4"));
  d.pin = "pair";
  assert.ok(add("0"));
  assert.equal(add("4"), "");
  assert.equal(claim(d, null, d.pin, now + day - hour), 1);
  assert.equal(claim(d, null, d.pin, now + day), 0);
  assert.equal(claim(d, null, "other", now + day + 3 * hour), 0);
  assert.equal(claim(d, null, d.pin, now + day + 3 * hour), 1);
  const db = store(":memory:");
  try {
    db.put("s", "p", d);
    assert.equal(claim(db.get("s", "p"), null, d.pin, now + day * 2), 0);
  } finally {
    db.close();
  }
});
test("late first review coalesces both stages; cancellation, disconnect and completion prevent overdue notices", () => {
  for (const action of ["late", "cancelExtra", "alertsOff", "done"]) {
    const d = empty();
    d.pin = "pair";
    const act = (c) => change(d, { revision: d.revision, ...c }, null, now);
    assert.equal(act({ ...follow, overdueAlert: true }), "");
    if (action === "late") {
      assert.equal(claim(d, null, d.pin, now + day), 1);
    } else {
      assert.equal(claim(d, null, d.pin, now), 1);
      assert.equal(act({ action, id: d.items[0].id }), "");
      if (action === "alertsOff")
        assert.equal(
          change(
            d,
            { action: "alertsOn", revision: d.revision },
            null,
            now,
            "pair",
          ),
          "",
        );
    }
    assert.equal(claim(d, null, "pair", now + 2 * day), 0);
  }
});
test("blocked tasks lead overdue reviews; tomorrow follows São Paulo date and keeps the original due time", () => {
  const d = empty();
  d.tasks = true;
  const task = { key: "x", blocked: true, title: "Sample task" };
  change(d, { ...follow, revision: d.revision }, null, now);
  const late = Date.parse("2030-01-03T01:00:00Z");
  observe(d, task, late);
  const items = view(d, task, late).items;
  assert.deepEqual(
    items.map((i) => i.overdue),
    [false, true],
  );
  assert.equal(items[0].kind, "blocked");
  for (const { id } of items)
    assert.equal(
      change(
        d,
        { action: "snooze", delay: "tomorrow", id, revision: d.revision },
        task,
        late,
      ),
      "",
    );
  const target = Date.parse("2030-01-03T12:00:00Z");
  assert.ok(
    view(d, task, target - 1).items.every((i) => !i.ready && i.snoozed),
  );
  assert.ok(view(d, task, target).items.every((i) => i.ready));
  assert.equal(d.items[0].due, now + day);
});
test("dismiss cannot delete a manual item; done cannot hide Tasks", () => {
  const d = empty();
  d.tasks = true;
  const task = { key: "v1", blocked: true, title: "Example" };
  observe(d, task, now);
  change(d, { ...follow, revision: d.revision }, task, now);
  const before = structuredClone(d);
  for (const command of [
    { action: "dismiss", id: d.items[0].id },
    { action: "done", id: "task:v1" },
  ]) {
    assert.ok(change(d, { ...command, revision: d.revision }, task, now));
    assert.deepEqual(d, before);
  }
});
test("a rejected owner mismatch cannot appear to save a new review", () => {
  const db = store(":memory:");
  try {
    const original = empty();
    db.put("session", "first", original);
    assert.throws(() => db.put("session", "other", empty()), /Unavailable/);
    assert.deepEqual(db.get("session", "first"), original);
    assert.equal(db.get("session", "other"), undefined);
  } finally {
    db.close();
  }
});

test("private return signal: opt-in, 15-minute threshold, uncertain outcome and no replay", async () => {
  const { observeReturns } = await import("./core.ts");
  const d = empty();
  const act = (action, id, pin = "pin") =>
    change(d, { action, id, revision: d.revision }, null, now, pin);
  const rows = [{ started: now, kind: "waiting", body: "not stored" }];
  observeReturns(d, rows, now);
  assert.equal(d.returns, undefined);
  assert.ok(act("returnsOn"));
  act("alertsOn");
  assert.ok(act("returnsOn", undefined, "other"));
  assert.equal(act("returnsOn"), "");
  observeReturns(d, [{ started: now - 10, kind: "interrupted" }], now);
  assert.equal(view(d, null, now).items.length, 0);
  observeReturns(d, rows, now);
  assert.ok(!JSON.stringify(d).includes("not stored"));
  assert.equal(claim(d, null, "pin", now + hour / 4 - 1), 0);
  assert.equal(claim(d, null, "pin", now + hour / 4), 1);
  observeReturns(d, rows, now);
  assert.equal(claim(d, null, "pin", now + 5 * hour), 0);
  observeReturns(d, [{ started: now, kind: "uncertain" }], now + hour);
  assert.equal(claim(d, null, "pin", now + hour), 0);
  assert.equal(claim(d, null, "other", now + 5 * hour), 0);
  assert.equal(claim(d, null, "pin", now + 5 * hour), 1);
  const id = view(d, null, now).items[0].id;
  assert.ok(act("done", id));
  assert.equal(act("dismiss", id), "");
  observeReturns(d, undefined, now);
  assert.equal(view(d, null, now).returnSource, "Unavailable");
  observeReturns(d, [{ started: now, kind: "uncertain" }], now);
  assert.equal(view(d, null, now).items.length, 0);
  for (const bad of [
    [{ started: now, kind: "other" }],
    [null],
    rows.concat(rows),
  ]) {
    observeReturns(d, bad, now);
    assert.equal(view(d, null, now).returnSource, "Unavailable");
  }
  observeReturns(d, [], now);
  assert.equal(d.returns.length, 0);
  act("alertsOn", undefined, "new");
  assert.equal(d.returnsSince, undefined);
});
