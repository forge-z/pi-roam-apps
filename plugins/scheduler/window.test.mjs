import test from "node:test";
import assert from "node:assert/strict";
import { openAgenda, next } from "./core.ts";
import { grid, advance } from "./window.ts";
const zone = "America/Sao_Paulo",
  clock = "07:00-22:00/30m",
  when = "daily " + clock;
const first = Date.parse("2026-12-20T10:00Z"),
  minute = 60000;
function fixture(t) {
  const db = openAgenda(":memory:");
  t.after(() => db.close());
  const run = (op, fields = {}, at = first - minute) =>
    db.handle({ op, scope: "A", ...fields }, at);
  const propose = (patch = {}) =>
    run("manage", {
      input: {
        action: "propose",
        when,
        text: "Read test data",
        zone,
        runs: 930,
        ...patch,
      },
    });
  const row = () => run("rows")[0];
  const approval = () => ({
    target: "main",
    id: row().id,
    snapshot: JSON.stringify(row()),
    isolated: true,
    window: true,
    inline: true,
  });
  const claim = (at) =>
    run("claimTask", { target: "main", isolation: true, busy: true }, at);
  return { run, propose, row, approval, claim };
}
test("one isolated proposal, exact approval, 31 slots per day, 30 days, no drift or duplicate claims", (t) => {
  const { run, propose, row, approval, claim } = fixture(t);
  assert.match(propose(), /Pending/);
  assert.equal(row().due, first);
  assert.equal(run("rows").length, 1);
  const ok = approval();
  assert.equal(claim(first), null);
  for (const patch of [
    { isolated: false },
    { window: false },
    { snapshot: "changed" },
    { scope: "B" },
  ])
    assert.equal(run("enableTask", { ...ok, ...patch }), false);
  assert.equal(run("enableTask", ok), true);
  assert.equal(run("enableTask", ok), false);
  for (let i = 0; i < 930; i++) {
    const due = first + (Math.floor(i / 31) * 1440 + (i % 31) * 30) * minute;
    assert.equal(row().due, due);
    assert.equal(row().remaining, 930 - i);
    assert.equal(claim(due - 1), null);
    const item = claim(due + 4900);
    assert.equal(item.isolated, true);
    assert.equal(item.skip, false);
    assert.equal(claim(due + 5000), null);
    run("finish", { ticket: item.ticket, status: "silent" }, due + 5500);
  }
  assert.equal(row(), undefined);
});
test("window totals explicit and bounded, endpoints aligned, no literal or fixed schedule escalation", (t) => {
  const { propose, row } = fixture(t);
  for (const patch of [
    { runs: undefined },
    { runs: 931 },
    { runs: 0 },
    { when: "daily 10:00", runs: 31 },
    { when: "daily 07:00-08:00/60m", runs: 61 },
    { action: "create", runs: undefined },
    ...[
      "22:00-07:00/30m",
      "07:00-07:00/30m",
      "07:00-22:01/30m",
      "07:00-24:00/30m",
      "07:00-22:00/5m",
      "07:00-22:00/0m",
    ].map((x) => ({ when: "daily " + x })),
  ]) {
    assert.doesNotMatch(propose(patch), /Pending/);
    assert.equal(row(), undefined);
  }
  assert.equal(grid("08:15-16:15/120m").slots, 5);
});
test("downtime consumes missed slots, never catches up outside the scheduled minute", (t) => {
  const { propose, claim, row, approval, run } = fixture(t);
  propose({ runs: 32 });
  run("enableTask", approval());
  assert.equal(claim(first + 901 * minute).skip, true);
  assert.equal(row().remaining, 1);
  assert.equal(row().due, first + 1440 * minute);
  assert.equal(claim(first + 1440 * minute).skip, false);
  assert.equal(row(), undefined);
  assert.deepEqual(advance(first + 90 * minute, first, 3, clock, zone), {
    remaining: 0,
    due: 0,
    skip: true,
  });
  assert.deepEqual(advance(first + 90 * minute, first, 5, clock, zone), {
    remaining: 1,
    due: first + 120 * minute,
    skip: false,
  });
});
test("pause revokes permission and old snapshots cannot re-enable", (t) => {
  const { propose, claim, row, approval, run } = fixture(t);
  propose();
  const old = approval();
  run("enableTask", old);
  run("manage", { input: { action: "pause", id: 1 } });
  assert.equal(row().target, null);
  assert.equal(run("enableTask", old), false);
  assert.equal(claim(first), null);
});
test("civil time skips gaps and uses the first occurrence of a repeated minute", () => {
  const nextUS = (iso) =>
    new Date(
      next(Date.parse(iso), "window", "01:00-03:00/30m", "America/New_York"),
    ).toISOString();
  assert.equal(nextUS("2026-03-08T06:30Z"), "2026-03-08T07:00:00.000Z");
  assert.equal(nextUS("2026-11-01T05:30Z"), "2026-11-01T07:00:00.000Z");
});
