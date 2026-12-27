import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import assert from "node:assert/strict";
import { openAgenda, next } from "./core.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const now = Date.parse("2026-12-18T13:00Z");
test("weekend, gap and fold", () => {
  assert.equal(
    next(now, "uteis", "09:00", "America/Sao_Paulo"),
    Date.parse("2026-12-21T12:00Z"),
  );
  assert.equal(
    next(
      Date.parse("2026-03-08T06:00Z"),
      "diario",
      "02:30",
      "America/New_York",
    ),
    Date.parse("2026-03-08T07:30Z"),
  );
  assert.equal(
    next(
      Date.parse("2026-11-01T05:31Z"),
      "diario",
      "01:30",
      "America/New_York",
    ),
    Date.parse("2026-11-02T06:30Z"),
  );
});
test("restart, duplicate command, isolation, claim once", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "agenda-")),
    path = join(dir, "db");
  let a = openAgenda(path);
  t.after(() => {
    a.close();
    rmSync(dir, { recursive: true });
  });
  const cmd = {
    scope: "A",
    op: "command",
    request: 10,
    text: "/agenda em 5m Teste",
  };
  const reply = a.handle(cmd, now);
  a.close();
  a = openAgenda(path);
  assert.equal(a.handle(cmd, now + 100), reply);
  const claim = { scope: "A", op: "claim" };
  assert.equal(a.handle(claim, now + 299999), null);
  assert.equal(a.handle({ ...claim, scope: "B" }, now + 300000), null);
  assert.match(a.handle(claim, now + 300000).text, /Teste/);
  assert.equal(a.handle(claim, now + 300001), null);
});
test("pause resume catch-up cancel and validation", (t) => {
  const a = openAgenda(":memory:");
  t.after(() => a.close());
  let request = 0;
  const cmd = (text) =>
    a.handle(
      {
        op: "command",
        scope: "A",
        request: ++request,
        text: "/agenda " + text,
      },
      now,
    );
  assert.match(cmd("diario 09:30 @Bad/Zone test"), /Invalid/);
  assert.match(cmd("em 0h test"), /Invalid/);
  assert.match(cmd("diario 09:30 test"), /Created/);
  const claim = () => a.handle({ op: "claim", scope: "A" }, now + 864000000);
  cmd("pausar 1");
  assert.equal(claim(), null);
  cmd("retomar 1");
  assert.ok(claim());
  assert.equal(claim(), null);
  cmd("cancelar 1");
  assert.match(cmd("listar"), /No reminders/);
});
test("agent-native updates preserve ids, local times and scope", (t) => {
  const a = openAgenda(":memory:");
  t.after(() => a.close());
  const run = (input, scope = "A") =>
    a.handle({ scope, op: "manage", input }, now);
  assert.match(
    run({ action: "create", when: "mon 08:00", text: "Revisar" }),
    /Created #1/,
  );
  assert.equal(
    a.handle({ op: "rows", scope: "A" })[0].due,
    Date.parse("2026-12-21T11:00Z"),
  );
  assert.match(run({ action: "delete", id: 1 }, "B"), /not found/);
  assert.match(
    run({ action: "update", id: 1, when: "2026-12-23T12:30" }),
    /Updated #1/,
  );
  assert.match(run({ action: "get", id: 1 }), /Revisar/);
  assert.match(run({ action: "update", id: 1, when: "bad" }), /Invalid/);
  assert.match(run({ action: "delete", id: 1 }), /Deleted/);
});

test("task is inert until reviewed; immutable, bounded and never claimed as a literal reminder", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "agenda-")),
    file = join(dir, "db");
  let a = openAgenda(file);
  t.after(() => {
    a.close();
    rmSync(dir, { recursive: true });
  });
  const run = (op, data = {}, time = now) =>
    a.handle({ scope: "A", op, ...data }, time);
  const create = {
    action: "propose",
    when: "daily 11:00",
    runs: 2,
    text: "Read the report",
  };
  assert.match(run("manage", { input: { ...create, runs: 31 } }), /1–30/);
  assert.match(run("manage", { input: create }), /Pending/);
  const snapshot = JSON.stringify(run("rows")[0]);
  const options = { id: 1, target: "main", snapshot };
  const later = now + 3600000;
  assert.equal(run("claimTask", options, later), null);
  assert.equal(run("enableTask", { ...options, scope: "B" }), false);
  assert.equal(run("enableTask", { ...options, snapshot: "old" }), false);
  assert.match(run("manage", { input: { id: 1, action: "resume" } }), /Review/);
  assert.equal(run("enableTask", options), true);
  assert.equal(run("enableTask", options), false);
  assert.match(
    run("manage", { input: { action: "update", id: 1, text: "new" } }),
    /replacement/,
  );
  assert.equal(run("claim", {}, later), null);
  assert.equal(run("claimTask", options, later).prompt, create.text);
  a.close();
  a = openAgenda(file);
  assert.equal(run("claimTask", options, later), null);
  assert.equal(run("rows")[0].remaining, 1);
  assert.equal(run("claimTask", options, later + 86400000).skip, false);
  assert.equal(run("rows").length, 0);
});
test("expired, late or moved tasks cannot start", (t) => {
  const a = openAgenda(":memory:");
  t.after(() => a.close());
  const run = (op, data = {}, time = now) =>
    a.handle({ scope: "A", op, ...data }, time);
  for (const changed of [false, true]) {
    run("manage", { input: { action: "propose", when: "1m", text: "Read" } });
    const r = run("rows")[0];
    const q = { target: "before", snapshot: JSON.stringify(r), id: r.id };
    assert.equal(run("enableTask", q, now + 60000), false);
    assert.equal(run("enableTask", q), true);
    assert.equal(
      run(
        "claimTask",
        { target: changed ? "after" : "before" },
        now + (changed ? 60000 : 7200000),
      ).skip,
      true,
    );
    if (changed) assert.equal(run("rows")[0].paused, 1);
  }
});

test("previous delivery columns are inert; existing approvals, schedules and counts survive", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "schedule-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "agenda.sqlite");
  openAgenda(file).close();
  const legacy = new DatabaseSync(file);
  legacy.exec(
    "ALTER TABLE reminders ADD COLUMN attention INTEGER DEFAULT 0; ALTER TABLE reminders ADD COLUMN deliveryRevision INTEGER DEFAULT 0;",
  );
  for (const flag of [0, 1])
    legacy
      .prepare(
        "INSERT INTO reminders(scope,body,due,mode,clock,zone,paused,remaining,target,attention) VALUES('task:test','Check',?,'diario','10:00','UTC',0,3,'isolated:main',?)",
      )
      .run(now, flag);
  legacy.close();
  const db = openAgenda(file);
  try {
    const run = (op) =>
      db.handle({ scope: "test", op, target: "main", isolation: true }, now);
    for (let i = 0; i < 2; i++) {
      const item = run("claimTask");
      assert.ok(item.isolated);
      assert.equal(item.attention, undefined);
      assert.equal(item.skip, false);
    }
    assert.ok(
      run("rows").every(
        (r) => r.remaining === 2 && r.target === "isolated:main" && r.due > now,
      ),
    );
  } finally {
    db.close();
  }
});

test("get returns the full body once and list previews preserve emoji", (t) => {
  const a = openAgenda(":memory:");
  t.after(() => a.close());
  const run = (input) => a.handle({ scope: "A", op: "manage", input }, now);
  const text = "x".repeat(89) + "🙂\nsecond line";
  run({ action: "create", when: "1h", text });
  const detail = run({ action: "get", id: 1 });
  assert.equal(detail.split("\n").slice(1).join("\n"), text);
  assert.equal(run({ action: "list" }).split("\n")[1], "x".repeat(89) + "🙂");
});

test("history rotation cannot discard the tracked AI ticket before report delivery", (t) => {
  const agenda = openAgenda(":memory:");
  t.after(() => agenda.close());
  let time = now;
  const run = (op, params = {}) =>
    agenda.handle({ scope: "sample", op, ...params }, time);
  run("manage", {
    input: { action: "propose", when: "1m", runs: 1, text: "Synthetic report" },
  });
  const row = run("rows")[0];
  const opts = { id: row.id, snapshot: JSON.stringify(row), target: "main" };
  assert.equal(run("enableTask", opts), true);
  time += 60000;
  const { ticket } = run("claimTask", opts);
  const reminders = () => {
    for (let i = 0; i < 10; i++)
      assert.match(
        run("manage", {
          input: { action: "create", when: "1m", text: "Reminder " + i },
        }),
        /Created/,
      );
    time += 60000;
    for (let i = 0; i < 10; i++) {
      const item = run("claim");
      assert.equal(run("finish", { ticket: item.ticket, ok: true }), 1);
      time += 5000;
    }
  };
  for (let i = 0; i < 5; i++) reminders();
  const history = () => run("rows", { history: true }).events;
  assert.equal(history().length, 50);
  assert.equal(run("finish", { ticket, status: "answered" }), 1);
  assert.equal(history().at(-1).status, "answered");
  reminders();
  assert.equal(history().length, 50);
  assert.ok(history().every((r) => r.status === "sent"));
});

test("resuming an already active reminder preserves the unclaimed occurrence", (t) => {
  const a = openAgenda(":memory:");
  t.after(() => a.close());
  const scope = "A";
  const command = (text, request, at) =>
    a.handle({ op: "command", scope, text, request }, at);
  assert.match(
    command("/agenda diario 10:01 @America/Sao_Paulo demo", 1, now),
    /Created/,
  );
  const at = now + 61000;
  command("/agenda retomar 1", 2, at);
  a.handle({ op: "manage", scope, input: { id: 1, action: "resume" } }, at);
  assert.match(a.handle({ op: "claim", scope }, at).text, /demo/);
  assert.equal(a.handle({ op: "claim", scope }, at + 1), null);
});
