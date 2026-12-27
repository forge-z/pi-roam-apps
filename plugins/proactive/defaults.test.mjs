import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { store } from "./store.ts";
import { empty, observeReturns } from "./core.ts";
import { resolve, configure, detach } from "./defaults.ts";
const scope = "a".repeat(64);
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "policy-"));
  const file = join(dir, "test.sqlite");
  let db = store(file);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const links = new Map();
  let now = 100;
  function add(s, extra = {}, account = scope, person = "owner") {
    db.put(s, person, {
      ...empty(),
      pin: "pair-" + s,
      pinnedAt: ++now,
      ...extra,
    });
    links.set(s, {
      target: "pair-" + s,
      defaultsScope: account,
      returns: () => [],
    });
  }
  const read = (s, person = "owner") =>
    resolve(db, s, person, () => links.get(s), ++now, [
      { workspace: "root", label: "Global", inherit: true },
      { workspace: s, label: "This chat", inherit: true },
    ]);
  const apply = (s, action, source, mode, live = read(s)) =>
    configure(
      db,
      s,
      "owner",
      live,
      {
        action,
        source,
        mode,
        expected: live.settings?.version,
        revision: live.d?.revision,
      },
      ++now,
    );
  const change = (...args) => assert.equal(apply(...args), "");
  add("A");
  add("B");
  return {
    links,
    add,
    read,
    apply,
    change,
    get db() {
      return db;
    },
    restart() {
      db.close();
      db = store(file);
    },
  };
}

test("one durable policy; no fan-out, no accidental migration or cross-account inheritance", (t) => {
  const f = setup(t);
  f.add("legacy", { tasks: true, goals: true, returnsSince: 12 });
  const legacy = f.db.get("legacy", "owner");
  assert.deepEqual(f.read("legacy").d, legacy);
  const untouched = f.db.get("B", "owner");
  f.change("A", "universal", "returns", "on");
  assert.deepEqual(f.db.get("B", "owner"), untouched);
  assert.equal(f.read("legacy").d.returnsSince, 12);
  f.restart();
  const b = f.read("B");
  assert.ok(b.d.returnsSince);
  assert.equal(b.d.tasks, false);
  f.add("later");
  const later = f.read("later");
  assert.equal(later.d.returnsSince, later.d.pinnedAt);
  f.add("other", {}, "b".repeat(64));
  assert.equal(f.read("other").d.returnsSince, undefined);
  f.add("guest", {}, scope, "another");
  assert.equal(f.read("guest", "another").d.returnsSince, undefined);
  f.db.clear("A", "owner");
  assert.ok(f.read("B").d.returnsSince);
});

test("each override survives global changes and restart; reset follows further changes", (t) => {
  const f = setup(t);
  for (const key of ["tasks", "goals", "returns"]) {
    f.change("A", "universal", key, "on");
    f.change("B", "override", key, "off");
    f.change("A", "universal", key, "off");
    f.change("A", "universal", key, "on");
    f.restart();
    const b = f.read("B");
    const value = key === "returns" ? "returnsSince" : key;
    assert.equal(!!b.d[value], false);
    assert.ok(f.read("A").d[value]);
    f.change("B", "override", key, "default");
    assert.ok(f.read("B").d[value]);
    f.change("A", "universal", key, "off");
    assert.equal(!!f.read("B").d[value], false);
    f.change("B", "override", key, "on");
    assert.ok(f.read("B").d[value]);
    assert.ok(!f.read("A").d[value]);
  }
});

test("suspended, paused, wrong target, wrong account, malformed or stale settings cannot write", (t) => {
  const f = setup(t);
  const old = f.read("A");
  f.change("B", "universal", "tasks", "on");
  assert.ok(f.apply("A", "universal", "goals", "on", old));
  assert.ok(!f.read("A").d.goals);
  const link = f.links.get("A");
  for (const missing of [
    undefined,
    { ...link, target: "other" },
    { ...link, defaultsScope: "b".repeat(64) },
    { ...link, defaultsScope: undefined },
  ]) {
    f.links.set("A", missing);
    assert.equal(f.read("A").suspended, true);
    assert.ok(f.apply("A", "universal", "goals", "on"));
  }
  f.links.set("A", link);
  f.add("paused", { paused: true });
  assert.equal(f.read("paused").d.tasks, false);
  assert.ok(f.apply("paused", "universal", "goals", "on"));
  assert.ok(f.apply("A", "universal", "returns", "default"));
  f.add("older");
  delete f.links.get("older").defaultsScope;
  assert.deepEqual(
    f.read("older").settings.rows.map((r) => r.source),
    ["tasks", "goals"],
  );
  assert.equal(f.read("older").d.tasks, false);
  assert.equal(f.read("B").d.goals, undefined);
});

test("no stale watch after disabled interval, local opt-out or pairing removal", (t) => {
  const f = setup(t);
  f.change("A", "universal", "returns", "on");
  const since = f.read("B").d.returnsSince;
  f.change("A", "universal", "returns", "off");
  f.change("A", "universal", "returns", "on");
  const d = f.read("B").d;
  assert.ok(d.returnsSince > since);
  observeReturns(d, [{ started: since, kind: "uncertain" }], 1000);
  assert.deepEqual(d.returns, []);
  f.change("B", "override", "returns", "off");
  f.change("B", "override", "returns", "default");
  const resumed = f.read("B").d;
  assert.ok(resumed.returnsSince > d.returnsSince);
  f.change("B", "override", "tasks", "off");
  f.change("A", "universal", "tasks", "on");
  const row = f.read("B").d;
  detach(row, 200);
  assert.equal(row.returnsSince, undefined);
  assert.equal(row.preferences.modes.tasks, "off");
  f.add("noFollow");
  delete f.links.get("noFollow").returns;
  assert.equal(f.read("noFollow").d.returnsSince, undefined);
});

test("one effective rule across place, Telegram, chat and bot opt-out, never a grant", (t) => {
  const f = setup(t);
  f.db.put("web", "owner", empty());
  f.change("A", "universal", "tasks", "off");
  f.change("B", "override", "tasks", "off");
  f.change("web", "place", "tasks", "on");
  assert.equal(f.read("A").d.tasks, false);
  assert.equal(f.read("web").d.tasks, true);
  assert.equal(f.read("web").d.pin, "");
  assert.ok(f.apply("web", "override", "tasks", "on"));
  assert.ok(f.apply("web", "universal", "goals", "on"));
  assert.ok(f.apply("web", "chat", "returns", "on"));
  f.change("A", "universal", "tasks", "default");
  f.change("B", "chat", "tasks", "on");
  f.restart();
  assert.equal(f.read("A").d.tasks, true);
  assert.equal(f.read("B").d.tasks, false);
  f.change("B", "override", "tasks", "default");
  f.change("web", "place", "tasks", "default");
  assert.equal(f.read("web").d.tasks, false);
  assert.equal(f.read("B").d.tasks, true);
  assert.equal(f.read("A").d.tasks, false);
});
