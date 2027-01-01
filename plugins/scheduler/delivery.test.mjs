import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { openAgenda } from "./core.ts";

const start = Date.UTC(2030, 0, 2, 6, 50),
  minute = 60000;
const input = {
  action: "watch",
  when: "daily 07:00-09:00/30m",
  runs: 5,
  zone: "UTC",
};
const claim = {
  op: "claimTask",
  target: "main",
  isolation: true,
  predicate: "delivery-v1",
};
function setup(db, scope = "one") {
  const run = (q, m = 0) => db.handle({ scope, ...q }, start + m * minute);
  const manage = (input, m = 0) => run({ op: "manage", input }, m);
  const watch = () => run({ op: "rows" }).find((r) => r.mode === "delivery-v1");
  const propose = () => assert.match(manage(input), /Pending delivery watch/);
  const approval = () => {
    const row = watch();
    return {
      op: "enableTask",
      id: row.id,
      isolated: true,
      target: "main",
      snapshot: JSON.stringify(row),
      predicate: claim.predicate,
    };
  };
  const enable = (m) => assert.equal(run(approval(), m), true);
  const deliver = (m, ok = false) => {
    manage({ action: "create", when: "1m", text: "untrusted-fixture" }, m - 1);
    const item = run({ op: "claim" }, m);
    assert.equal(run({ op: "finish", ticket: item.ticket, ok }, m), 1);
    return item.ticket;
  };
  return { run, manage, watch, approval, enable, propose, deliver };
}
function memory(t) {
  const db = openAgenda(":memory:");
  t.after(() => db.close());
  return db;
}

test("dedicated bounded proposals are inert; only exact private review can activate", (t) => {
  const db = memory(t);
  const { run, manage, watch, approval, enable, propose } = setup(db);
  for (const patch of [
    { runs: 6 },
    { runs: undefined },
    { text: "not a supported predicate" },
    { when: "1h" },
    { when: "daily 07:00" },
  ])
    assert.doesNotMatch(manage({ ...input, ...patch }), /Pending/);
  const dense = { ...input, when: "daily 07:00-09:00/1m" };
  assert.doesNotMatch(manage({ ...dense, runs: 49 }), /Pending/);
  assert.match(setup(db, "dense").manage({ ...dense, runs: 48 }), /Pending/);
  propose();
  assert.doesNotMatch(manage(input), /Pending/);
  const grant = approval();
  assert.equal(run(claim, 10), null);
  for (const patch of [
    { scope: "other" },
    { predicate: undefined },
    { predicate: "other" },
    { isolated: false },
    { inline: true },
    { snapshot: JSON.stringify({ ...watch(), remaining: 4 }) },
  ])
    assert.equal(run({ ...grant, ...patch }), false);
  assert.equal(run(grant, 10), false);
  assert.match(manage({ action: "resume", id: watch().id }), /Review/);
  assert.equal(watch().paused, 1);
  enable();
  assert.equal(run(grant), false);
  assert.equal(run({ ...claim, predicate: undefined }, 10), null);
  assert.equal(watch().remaining, 5);
  assert.equal(run({ op: "claim" }, 10), null);
  assert.equal(run({ ...claim, target: "other" }, 10), null);
  assert.equal(watch().paused, 1);
  assert.equal(run(grant), false);
});

test("no backlog, successes, other pairing or duplicated finishes; empty slots spend no AI budget", (t) => {
  const db = memory(t);
  const { run, watch, propose, enable, deliver } = setup(db);
  deliver(-1);
  propose();
  enable();
  setup(db, "other").deliver(3);
  deliver(4, true);
  assert.equal(run(claim, 10), null);
  assert.equal(watch().remaining, 4);
  assert.equal(watch().budget, 3);
  const ticket = deliver(15);
  const match = run(claim, 40);
  assert.equal(match.prompt, undefined);
  assert.equal(match.evidence.length, 1);
  assert.deepEqual(
    { ...match.evidence[0] },
    { id: 5, at: start + 15 * minute, status: "failed" },
  );
  assert.equal(watch().budget, 2);
  assert.equal(run({ op: "finish", ticket, ok: false }, 42), 0);
  assert.equal(run(claim, 40), null);
  assert.equal(run(claim, 70), null);
  assert.equal(watch().budget, 2);
});

test("bounded newest evidence survives history rotation; three batches exhaust the turn cap", (t) => {
  const { run, watch, propose, enable, deliver } = setup(memory(t));
  propose();
  enable();
  for (let i = 0; i < 60; i++) deliver(2);
  for (let i = 0; i < 55; i++) deliver(4, true);
  const match = run(claim, 10);
  assert.deepEqual(
    match.evidence.map((r) => r.id),
    [54, 55, 56, 57, 58, 59, 60, 61],
  );
  for (const at of [40, 70]) {
    deliver(at - 1);
    assert.equal(run(claim, at).evidence.length, 1);
  }
  assert.equal(watch(), undefined);
  assert.equal(run(claim, 100), null);
});

test("pause clears evidence, late polls do not launch, expiry drops queued failures", (t) => {
  const { run, watch, manage, propose, enable, deliver } = setup(memory(t));
  propose();
  enable();
  deliver(3);
  manage({ action: "pause", id: watch().id }, 4);
  enable(5);
  assert.equal(run(claim, 10), null);
  deliver(15);
  assert.equal(run(claim, 41), null);
  assert.equal(run(claim, 1440), null);
  assert.equal(watch(), undefined);
  assert.equal(
    run({ op: "rows", history: true }).events[0].status,
    "watch expired",
  );
});

test("SIGKILL after commit before launch: event stays consumed, slot and budget never refunded", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "synthetic-delivery-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "agenda.sqlite");
  let db = openAgenda(file);
  const f = setup(db);
  f.propose();
  f.enable();
  f.deliver(3);
  db.close();
  const child = spawnSync(process.execPath, [
    "--input-type=module",
    "-e",
    `
 import {openAgenda} from ${JSON.stringify(new URL("./core.ts", import.meta.url).href)};
 const db=openAgenda(process.argv[1]);
 if(db.handle(${JSON.stringify({ ...claim, scope: "one" })},${start + 10 * minute}).evidence.length===1)process.kill(process.pid,"SIGKILL");`,
    file,
  ]);
  assert.equal(child.signal, "SIGKILL", child.stderr.toString());
  db = openAgenda(file);
  t.after(() => db.close());
  const { run, watch } = setup(db);
  assert.equal(
    run({ op: "rows", history: true }).events[0].status,
    "diagnostic claimed",
  );
  assert.equal(watch().remaining, 4);
  assert.equal(watch().budget, 2);
  assert.equal(run(claim, 10), null);
  assert.equal(run(claim, 40), null);
});
