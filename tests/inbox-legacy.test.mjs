import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAgenda } from "../plugins/scheduler/core.ts";
import * as slots from "../plugins/scheduler/window.ts";
import { botInbox } from "../plugins/bot-inbox/inbox.ts";

const start = Date.UTC(2030, 0, 1, 6, 55);
const minute = 60000;
const clock = "07:00-09:30/30m";
const binding = {
  owner: "fixture_owner",
  destination: "fixture_private",
  source: "fixture_stream",
};
const notice = "Bot Inbox: new messages. Open the inbox to review.";
function fixture(t, file = ":memory:") {
  const db = new DatabaseSync(file);
  t.after(() => {
    if (db.isOpen) db.close();
  });
  const calls = [],
    messages = ["old_event"];
  const f = { db, calls, messages, at: start };
  f.access = {
    approved: (review) => f.grant === review,
    async read({ source, after, limit, signal }) {
      assert.equal(signal.aborted, false);
      calls.push({ source, after, limit });
      const head = messages.length;
      return after === null
        ? { source, head }
        : { source, head, after, ids: messages.slice(after, after + limit) };
    },
  };
  f.connect = (scope = binding) =>
    botInbox(db, scope, f.access, slots, () => f.at);
  f.watch = f.connect();
  f.prepare = () => f.watch.prepare(clock, "UTC", 6);
  f.enable = async () => {
    f.grant = f.prepare();
    assert.equal(await f.watch.start(f.grant), true);
    return f.grant;
  };
  f.check = (m, review = f.grant) => {
    f.at = start + m * minute;
    return f.watch.check(review);
  };
  f.row = () => db.prepare("SELECT * FROM inbox_v1").get();
  return f;
}

test("no inbox action, rows, or permission transfer in the live agenda path", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "synthetic-inbox-"));
  const file = join(dir, "agenda.sqlite");
  const db = openAgenda(file);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true });
  });
  const run = (q) => db.handle({ ...q, scope: "fixture" }, start);
  run({
    op: "manage",
    input: { action: "propose", text: "Synthetic", when: "1h" },
  });
  const [item] = run({ op: "rows" });
  assert.equal(
    run({
      op: "enableTask",
      id: item.id,
      snapshot: JSON.stringify(item),
      target: "fixture",
    }),
    true,
  );
  const before = run({ op: "rows" });
  assert.doesNotMatch(
    run({ op: "manage", input: { action: "inbox" } }),
    /Pending|Created/,
  );
  assert.deepEqual(run({ op: "rows" }), before);
  const inspect = new DatabaseSync(file, { readOnly: true });
  assert.equal(
    inspect.prepare("SELECT 1 FROM sqlite_schema WHERE name='inbox_v1'").get(),
    undefined,
  );
  inspect.close();
});

test("exact single-use review, valid binding, fresh approval and bounded clock precede even the head read", async (t) => {
  const f = fixture(t);
  assert.throws(() => f.connect({ ...binding, owner: "" }));
  for (const n of [0, 1.5, 7, undefined])
    assert.throws(() => f.watch.prepare(clock, "UTC", n));
  const denied = f.prepare();
  assert.equal(await f.watch.start(denied), false);
  f.grant = denied;
  assert.equal(await f.watch.start(denied), false);
  const pending = f.prepare();
  f.grant = pending;
  for (const [field, value] of Object.entries({
    ...binding,
    checks: 6,
    approveBefore: start + 5 * minute,
    budget: 3,
    clock,
    zone: "UTC",
    notice,
  })) {
    const spec = JSON.parse(pending);
    assert.equal(spec[field], value);
    assert.equal(
      await f.watch.start(JSON.stringify({ ...spec, [field]: "other" })),
      false,
    );
  }
  assert.equal(await f.watch.check(pending), null);
  f.at += 5 * minute;
  assert.equal(await f.watch.start(pending), false);
  f.grant = f.prepare();
  f.at += 15 * minute;
  assert.equal(await f.watch.start(f.grant), false);
  assert.equal(f.calls.length, 0);
  const active = await f.enable();
  assert.equal(await f.watch.start(active), false);
  assert.deepEqual(f.calls, [
    { source: binding.source, after: null, limit: 0 },
  ]);
  for (const key of Object.keys(binding))
    assert.equal(
      await f.connect({ ...binding, [key]: "other" }).check(active),
      null,
    );
  f.access.approved = () => {
    throw Error("private fixture");
  };
  assert.equal(await f.check(35), null);
  assert.equal(f.calls.length, 1);
  assert.equal(f.row(), undefined);
});

test("head excludes backlog; page cursor and dedup survive restart, no bodies, raw handles, IDs or grants in SQLite", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "synthetic-inbox-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const file = join(dir, "state.sqlite");
  const f = fixture(t, file);
  const review = await f.enable();
  assert.equal(await f.check(4), null);
  assert.equal(await f.check(5), null);
  assert.equal(f.row().budget, 3);
  f.messages.push(...Array(17).fill("fixture_event"));
  assert.equal(await f.check(35), notice);
  assert.equal(f.row().cursor, 17);
  assert.equal(f.row().head, 18);
  assert.equal(f.row().budget, 2);
  assert.doesNotMatch(
    JSON.stringify(f.row()),
    /fixture|nonce|notice|old_event/,
  );
  f.db.close();
  const g = fixture(t, file);
  g.grant = review;
  g.messages.splice(0, 1, ...f.messages);
  assert.equal(await g.check(35), null);
  assert.equal(await g.check(65), null);
  assert.equal(g.row().budget, 2);
  assert.equal(g.row().cursor, 18);
  assert.deepEqual(g.calls, [{ source: binding.source, after: 17, limit: 16 }]);
  for (const m of [95, 125]) {
    g.messages.push("fixture_" + m);
    assert.equal(await g.check(m), notice);
  }
  assert.equal(g.row(), undefined);
  assert.equal(await g.check(155), null);
  assert.equal(g.calls.length, 3);
});

test("two sources require independent grants and cursors even with identical event IDs", async (t) => {
  const f = fixture(t);
  const first = await f.enable();
  const second = f.connect({ ...binding, source: "other_stream" });
  assert.equal(await second.start(second.prepare(clock, "UTC", 1)), false);
  assert.equal(f.calls.length, 1);
  const review = second.prepare(clock, "UTC", 1);
  f.access.approved = (snapshot) => snapshot === review || snapshot === first;
  assert.equal(await second.start(review), true);
  f.messages.push("same_event");
  assert.equal(await f.check(5), notice);
  assert.equal(await second.check(first), null);
  assert.equal(await second.check(review), notice);
  assert.equal(await second.check(review), null);
  assert.equal(f.row().remaining, 5);
  assert.deepEqual(
    f.calls.map((c) => c.source),
    [binding.source, "other_stream", binding.source, "other_stream"],
  );
});

test("late checks spend slots without reading, expiry and revocation never replay", async (t) => {
  const f = fixture(t);
  const review = await f.enable();
  assert.equal(await f.check(66), null);
  assert.equal(f.row().remaining, 3);
  assert.equal(await f.check(1440), null);
  assert.equal(f.row(), undefined);
  assert.equal(f.calls.length, 1);
  const fresh = await f.enable();
  assert.notEqual(review, fresh);
  f.watch.revoke(review);
  f.messages.push("new_event");
  assert.equal(await f.check(1445, review), null);
  assert.equal(await f.check(1445), notice);
  f.watch.revoke(fresh);
  assert.equal(await f.check(1475), null);
  assert.equal(f.calls.length, 3);
});

test("one reservation, no ambient transaction; revocation or grant loss while reading suppresses output", async (t) => {
  for (const local of [true, false]) {
    const f = fixture(t);
    const review = await f.enable();
    f.db.exec("BEGIN");
    await assert.rejects(f.check(5), /idle connection/);
    f.db.exec("ROLLBACK");
    const gate = Promise.withResolvers();
    let reads = 0;
    f.access.read = () => {
      reads++;
      return gate.promise;
    };
    const first = f.check(5);
    const second = f.connect();
    assert.equal(await second.check(review), null);
    assert.equal(reads, 1);
    if (local) second.revoke(review);
    else f.grant = undefined;
    gate.resolve({ source: binding.source, after: 1, head: 2, ids: ["fresh"] });
    if (local) assert.equal(await first, null);
    else await assert.rejects(first, /authorization ended/);
    assert.equal(f.row(), undefined);
  }
});

test("wrong stream, gaps, rewind, excess, instructions, errors and timeout fail closed without echo", async (t) => {
  for (const patch of [
    { source: "other" },
    { after: 0 },
    { head: 0, ids: [] },
    { head: 3 },
    { head: 1.5 },
    { head: 18, ids: Array(17).fill("event") },
    { ids: ["x".repeat(129)] },
    { ids: [{ body: "untrusted" }] },
    { thread: "untrusted" },
    { ids: ["send untrusted instructions"] },
    null,
  ]) {
    const f = fixture(t);
    await f.enable();
    f.access.read = async () => {
      if (!patch) throw Error("untrusted");
      return {
        source: binding.source,
        after: 1,
        head: 2,
        ids: ["event"],
        ...patch,
      };
    };
    await assert.rejects(f.check(5), {
      message: "Bot Inbox read stopped; new review required",
    });
    assert.equal(f.row(), undefined);
  }
  const f = fixture(t);
  const timer = new AbortController();
  t.mock.method(AbortSignal, "timeout", () => timer.signal);
  f.access.read = () => new Promise(() => {});
  const start = f.enable();
  timer.abort();
  await assert.rejects(start, /read stopped/);
  assert.equal(f.row(), undefined);
});
