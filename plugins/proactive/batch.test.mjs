import test from "node:test";
import assert from "node:assert/strict";
import { store } from "./store.ts";
import { empty } from "./core.ts";
import { batchControl } from "./batch.ts";

function fixture(t) {
  const db = store(":memory:");
  t.after(() => db.close());
  const pairs = new Map();
  const add = (key, options = {}) => {
    const row = { ...empty(), pin: "destination-" + key, ...options };
    db.put(key, "owner", row);
    pairs.set(key, {
      target: row.pin,
      account: "first-account",
      returns: async () => {
        throw Error("preview must not read returns");
      },
    });
  };
  for (const name of ["A", "B", "C", "D"]) add(name);
  const ctx = { principal: { kind: "person", person: "owner" } };
  const skip = new Set();
  let revoke = false;
  const batch = batchControl(
    () => db,
    (k) => pairs.get(k),
    async (k, _, watch) => {
      if (skip.has(k)) throw Error("shared");
      if (revoke) watch.revoke();
    },
  );
  const act = (action, ticket, anchor = "A", context = ctx) =>
    batch(anchor, "owner", { action, ticket }, context);
  const read = (k) => db.get(k, "owner");
  return { db, pairs, act, read, add, skip, revoke: () => (revoke = true) };
}

test("one confirmation changes only the requested source on the current verified private group", async (t) => {
  const { act, add, pairs, read, skip } = fixture(t);
  add("paused", { paused: true });
  add("off", { pin: "" });
  add("shared");
  skip.add("shared");
  add("different");
  pairs.get("different").account = "other";
  add("moved");
  pairs.get("moved").target = "different";
  add("absent");
  pairs.delete("absent");
  add("existing", { returnsSince: 123, tasks: true });
  const existing = read("existing");
  const preview = await act("returnsOn");
  assert.equal(preview.eligible, 5);
  assert.equal(preview.count, 4);
  assert.doesNotMatch(
    JSON.stringify(preview),
    /destination|first-account|existing/,
  );
  assert.equal(read("A").returnsSince, undefined);
  const result = await act("returnsOn", preview.ticket);
  assert.equal(result.count, 4);
  for (const k of ["A", "B", "C", "D"]) {
    assert.ok(read(k).returnsSince);
    assert.equal(read(k).tasks, false);
    assert.equal(read(k).pin, "destination-" + k);
  }
  for (const k of ["paused", "off", "shared", "different", "moved", "absent"])
    assert.equal(read(k).returnsSince, undefined);
  assert.deepEqual(read("existing"), existing);
  assert.equal((await act("returnsOn")).ticket, undefined);
  add("future");
  assert.equal(read("future").returnsSince, undefined);
  for (const action of [
    "tasksOn",
    "goalsOn",
    "tasksOff",
    "goalsOff",
    "returnsOff",
  ]) {
    const ticket = (await act(action)).ticket;
    assert.ok(ticket);
    assert.ok((await act(action, ticket)).count);
    assert.equal((await act(action, ticket)).count, 0);
  }
  assert.equal(read("A").returnsSince, undefined);
  assert.equal(read("A").tasks, false);
  assert.equal(read("A").goals, false);
});

test("ticket rejects wrong owner, different source, changed membership, revisions, expired or revoked access", async (t) => {
  for (const mode of [
    "source",
    "expired",
    "revoked",
    "shared",
    "target",
    "extra",
    "revision",
    "anchor",
    "missing",
  ]) {
    const { db, act, add, pairs, read, skip, revoke } = fixture(t);
    await assert.rejects(
      act("tasksOn", undefined, "A", { principal: { kind: "worker" } }),
    );
    await assert.rejects(
      act("tasksOn", undefined, "A", {
        principal: { kind: "person", person: "guest" },
      }),
    );
    const { ticket } = await act("tasksOn");
    assert.ok(ticket);
    if (mode === "shared") skip.add("B");
    if (mode === "revoked") revoke();
    if (mode === "extra") add("new");
    if (mode === "revision") {
      const row = read("B");
      row.revision++;
      db.put("B", "owner", row);
    }
    if (mode === "target") pairs.get("C").target = "other";
    if (mode === "missing") pairs.delete("D");
    const now = Date.now();
    const clock =
      mode === "expired"
        ? t.mock.method(Date, "now", () => now + 120001)
        : null;
    const result = await act(
      mode === "source" ? "goalsOn" : "tasksOn",
      ticket,
      mode === "anchor" ? "B" : "A",
    );
    clock?.mock.restore();
    assert.equal(result.count, 0, mode);
    assert.equal(read("A").tasks, false);
    assert.equal(read("A").goals, undefined);
  }
});

test("failed write rolls the entire batch back and consumes the ticket", async (t) => {
  const { db, act, read } = fixture(t);
  const { ticket } = await act("returnsOn");
  const original = db.put;
  db.put = (k, ...args) => {
    if (k === "C") throw Error("simulated");
    original(k, ...args);
  };
  await assert.rejects(act("returnsOn", ticket), /simulated/);
  for (const k of ["A", "B", "C", "D"])
    assert.equal(read(k).returnsSince, undefined);
  assert.equal((await act("returnsOn", ticket)).count, 0);
});
