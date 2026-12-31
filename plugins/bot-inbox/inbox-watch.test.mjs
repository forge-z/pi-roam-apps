import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { inboxWatch, recentBatches, TemporaryRead } from "./inbox.ts";

const minute = 60000,
  day = 1440 * minute;
const start = Date.UTC(2032, 0, 2, 9, 59); // 06:59 São Paulo
const thread = "12345678-1234-4123-8456-123456789abc";
const post = "t_" + thread;
const reply = (n) => `r_${thread}_${n}`;
const source = "fixture_box_" + "a".repeat(32);
function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const f = {
    db,
    at: start,
    key: "b".repeat(64),
    bot: "fixture_box",
    main: "fixture_main",
    reads: [],
    local: 0,
    events: [post],
  };
  f.link = {
    session: "fixture_session",
    owner: "fixture_owner",
    target: "a".repeat(64),
    main: async () => f.main,
  };
  const probe = async (link, q, signal, expected) => {
    if (!f.key) throw Error("sensitive");
    const { key, bot } = f;
    if (q === undefined) {
      f.local++;
      return { key, bot };
    }
    f.reads.push({ q, expected, aborted: signal.aborted });
    if (expected !== key) throw Error();
    const { after } = q;
    const page = { source, head: f.events.length };
    if (after !== undefined)
      Object.assign(page, { after, ids: f.events.slice(after, after + 16) });
    await f.during?.();
    return { key, bot, page: { ...page, ...f.patch } };
  };
  f.open = () => inboxWatch(db, probe, () => f.at);
  f.watch = f.open();
  f.review = () => f.watch.review(f.link);
  f.change = (token, mode = "notice") => f.watch.change(f.link, token, mode);
  f.enable = async (mode) => {
    const { active, token } = await f.review();
    assert.ok(token && !active);
    assert.match(await f.change(token, mode), /enabled/);
  };
  f.check = async (m, seconds = 0) => {
    f.at = start + m * minute + seconds * 1000;
    const hit = await f.watch.dispatchCheck(f.link);
    if (hit && hit.kind !== "failure") {
      assert.ok(await hit.current(true));
      assert.ok(hit.claim());
      hit.ack();
    }
    return hit;
  };
  f.due = () => f.watch.due(f.link);
  f.row = () => db.prepare("SELECT * FROM inbox_watch").get();
  f.history = (link = f.link) =>
    recentBatches(db, link, f.at).map((row) => ({ ...row }));
  return f;
}

test("local review only; exact private one-use approval before first slot and 15 minutes", async (t) => {
  const f = fixture(t);
  assert.equal(f.due(), false);
  assert.equal(await f.check(0), undefined);
  assert.equal(f.local, 0);
  const card = await f.review();
  for (const word of [
    "fixture_box.changes",
    "America/Sao_Paulo",
    "24/7",
    "5,760",
    "15 seconds",
    "930",
    "30 days",
    "authorized tools",
    "charges",
    "Crons unchanged",
  ])
    assert.ok(card.text.includes(word));
  await f.change(card.token, "off");
  await f.change(card.token);
  for (const [name, value] of Object.entries({
    owner: "other",
    session: "other",
    target: "0".repeat(64),
  })) {
    const { token } = await f.review();
    await f.watch.change({ ...f.link, [name]: value }, token, "agent");
    await f.change(token);
  }
  const old = await f.review();
  f.at += minute;
  await f.change(old.token);
  f.at -= 60 * minute;
  const expired = await f.review();
  f.at += 15 * minute;
  await f.change(expired.token);
  const changed = await f.review();
  f.key = "c".repeat(64);
  await f.change(changed.token);
  assert.deepEqual(f.reads, []);
  const { token } = await f.review();
  f.at += 30000; // Reading the review can take longer than a poll interval.
  await Promise.all([f.change(token), f.change(token, "agent")]);
  assert.deepEqual(f.reads, [{ q: {}, expected: f.key, aborted: false }]);
  assert.equal(f.row().mode, "notice");
  const stop = await f.review();
  assert.ok(stop.active);
  f.key = undefined;
  await f.change(stop.token, "off");
  assert.equal(f.row(), undefined);
  assert.equal((await f.review()).token, undefined);
});

test("baseline excludes history; civil minute bounds, restart, overnight events and one prefix per check", async (t) => {
  const f = fixture(t);
  await f.enable("agent");
  // Simulate a watch approved before 24/7 or 15-second checks were available.
  f.db.exec("DROP TABLE inbox_all_day; DROP TABLE inbox_15s");
  f.watch = f.open();
  assert.match((await f.review()).text, /60 seconds.*07:00–22:00/);
  const local = f.local;
  f.at += minute;
  assert.ok(f.due());
  assert.equal(f.local, local);
  assert.equal(await f.check(1), undefined);
  assert.equal(await f.check(1, 15), undefined);
  assert.equal(f.due(), false);
  assert.equal(f.row().budget, 930);
  const ids = Array.from({ length: 17 }, (_, i) => reply(i + 1));
  f.events.push(...ids);
  const first = await f.check(901); // 22:00
  assert.equal(first.kind, "agent");
  assert.deepEqual(first.ids, ids.slice(0, 16));
  assert.equal(first.bot, f.bot);
  assert.ok(await first.current());
  f.watch = f.open();
  for (const m of [901, 902, 1440]) assert.equal(await f.check(m), undefined);
  assert.deepEqual((await f.check(1441)).ids, ids.slice(16));
  assert.deepEqual(
    f.reads.map((r) => r.q),
    [{}, { source, after: 1 }, { source, after: 1 }, { source, after: 17 }],
  );
  assert.equal(f.row().budget, 928);
  assert.doesNotMatch(
    JSON.stringify([
      f.row(),
      ...f.db.prepare("SELECT * FROM inbox_seen").all(),
    ]),
    /fixture|12345678-1234|b{64}/,
  );
  f.at = start + 30 * day;
  assert.equal(await first.current(), false);
  assert.equal(await f.check(30 * 1440 + 1), undefined);
  assert.equal(f.reads.length, 4);
});

test("legacy 24/7 grants stay on minute slots until a fresh approval", async (t) => {
  const f = fixture(t);
  await f.enable();
  f.db.exec("DROP TABLE inbox_15s");
  f.watch = f.open();
  const card = await f.review();
  assert.match(card.text, /60 seconds.*24\/7/);
  f.events.push(reply(1));
  f.during = () => (f.at += 15000);
  assert.deepEqual((await f.check(904)).ids, [reply(1)]); // 22:03
  f.during = undefined;
  f.watch = f.open();
  assert.equal(f.due(), false);
  assert.equal(await f.check(904, 45), undefined);
  assert.equal(f.reads.length, 2);
  await f.change((await f.review()).token, "off");
  await f.enable();
  assert.match((await f.review()).text, /15 seconds.*24\/7/);
  assert.equal(await f.check(905, 29), undefined);
  assert.equal(f.due(), false);
  f.events.push(reply(2));
  assert.deepEqual((await f.check(905, 30)).ids, [reply(2)]);
  assert.equal(f.row().due, start + 905 * minute + 45000);
});

test("invalid baseline never arms a watch or echoes provider data", async (t) => {
  for (const patch of [
    { source: "other_" + "a".repeat(32) },
    { source: source + "0" },
    { head: -1 },
    { head: 2 ** 53 },
    { body: "sensitive" },
  ]) {
    const f = fixture(t);
    f.patch = patch;
    const { token } = await f.review();
    assert.doesNotMatch(await f.change(token), /sensitive|enabled/);
    assert.equal(f.row(), undefined);
  }
});

test("invalid pages or unclassified failures stop with one revocable generic warning and no cursor/budget advance", async (t) => {
  for (const patch of [
    null,
    { source: source.replace(/a$/, "d") },
    { after: 0 },
    { head: 0, ids: [] },
    { head: 3 },
    { head: 2.5 },
    { body: "sensitive" },
    { ids: [] },
    { ids: [post, post], head: 3 },
    ...[
      "t_invalid",
      post.toUpperCase(),
      post + "_1",
      reply(0),
      reply("01"),
      reply(-1),
      reply(2 ** 53),
      reply("1\n"),
      { body: "sensitive" },
    ].map((id) => ({ ids: [id] })),
  ]) {
    const f = fixture(t);
    await f.enable("agent");
    f.events.push(reply(1));
    if (patch) f.patch = patch;
    else
      f.during = () => {
        throw Error("sensitive");
      };
    const fail = await f.check(1);
    assert.equal(fail.kind, "failure");
    assert.deepEqual(fail.ids, []);
    assert.ok(await fail.current());
    assert.equal(f.row().cursor, 1);
    assert.equal(f.row().budget, 930);
    assert.equal(await f.check(2), undefined);
    assert.equal(f.reads.length, 2);
    f.patch = f.during = undefined;
    await f.enable();
    assert.equal(await fail.current(), false);
  }
});

test("one durable reservation; stop during baseline or poll wins; no ambient transactions", async (t) => {
  for (const baseline of [true, false]) {
    const f = fixture(t);
    if (!baseline) await f.enable();
    const entered = Promise.withResolvers(),
      gate = Promise.withResolvers();
    f.during = () => {
      entered.resolve();
      return gate.promise;
    };
    const other = f.open();
    const blocked = baseline ? f.change((await f.review()).token) : f.check(1);
    await entered.promise;
    assert.equal(other.due(f.link), false);
    assert.equal(await other.dispatchCheck(f.link), undefined);
    const { token } = await other.review(f.link);
    await other.change(f.link, token, "off");
    gate.resolve();
    const result = await blocked;
    if (!baseline) assert.equal(result, undefined);
    assert.equal(f.row(), undefined);
    assert.equal(f.reads.length, baseline ? 1 : 2);
    f.db.exec("BEGIN");
    await assert.rejects(f.check(2), /idle connection/);
    f.db.exec("ROLLBACK");
  }
});

test("access or pin drift before, during and after a claim permanently revokes without a send", async (t) => {
  for (const stage of ["before", "during", "after"])
    for (const change of [
      { key: undefined },
      { key: "1".repeat(64) },
      { main: "other" },
      { bot: "other" },
    ]) {
      const f = fixture(t);
      await f.enable();
      const drift = () => Object.assign(f, change);
      f.events.push(reply(1));
      if (stage === "before") drift();
      if (stage === "during") f.during = drift;
      const hit = await f.check(1);
      if (stage === "after") {
        assert.equal(hit.kind, "notice");
        drift();
        assert.equal(await hit.current(), false);
      } else assert.equal(hit, undefined);
      assert.equal(f.row(), undefined);
      assert.equal(f.reads.length, stage === "before" ? 1 : 2);
    }
});

test("a superseded read cannot claim twice or cancel the newer slot", async (t) => {
  const f = fixture(t);
  await f.enable();
  f.events.push(reply(1));
  const entered = Promise.withResolvers(),
    gate = Promise.withResolvers();
  f.during = () => {
    entered.resolve();
    return gate.promise;
  };
  const first = f.check(1);
  await entered.promise;
  f.during = undefined;
  const second = await f.check(1, 15);
  gate.resolve();
  assert.equal(await first, undefined);
  assert.ok(await second.current());
  assert.equal(f.row().budget, 929);
  f.watch = f.open();
  f.events.push(reply(1));
  const warning = await f.check(3);
  assert.equal(warning.kind, "failure");
  assert.equal(f.row().cursor, 2);
  assert.equal(await second.current(), false);
  assert.ok(await warning.current());
});

test("930 total batches, not daily; the final claim survives exhaustion but never renews", async (t) => {
  const f = fixture(t);
  await f.enable("agent");
  let last;
  for (let i = 1; i <= 930; i++) {
    f.events.push(reply(i));
    last = await f.check(i <= 901 ? i : 1440 + i - 901);
    assert.equal(last.kind, "agent");
  }
  assert.equal(f.row().budget, 0);
  assert.ok(await last.current());
  assert.equal(await f.check(1470), undefined);
  assert.equal(f.due(), false);
  assert.equal(f.reads.length, 931);
});

test("a hung read is bounded even if the provider ignores cancellation", async (t) => {
  const f = fixture(t);
  await f.enable();
  let timer;
  t.mock.method(AbortSignal, "timeout", () => {
    timer = new AbortController();
    return timer.signal;
  });
  f.during = () => {
    timer.abort();
    return new Promise(() => {});
  };
  const hit = await f.check(1);
  assert.equal(hit, undefined);
  assert.equal(f.row().failed, 0);
  assert.equal(await f.check(1), undefined);
  f.during = undefined;
  f.events.push(reply(1));
  assert.deepEqual((await f.check(2)).ids, [reply(1)]);
});

test("a late result cannot claim after its 15-second slot or lose the unread item", async (t) => {
  const f = fixture(t);
  await f.enable("agent");
  f.events.push(reply(1));
  f.during = () => {
    f.at += 15000;
  };
  assert.equal(await f.check(901), undefined);
  assert.equal(f.row().cursor, 1);
  assert.equal(f.row().budget, 930);
  f.during = undefined;
  assert.deepEqual((await f.check(901, 15)).ids, [reply(1)]);
});

test("direct replies require separate live approval on an existing agent watch", async (t) => {
  const f = fixture(t);
  const open = (canReply) =>
    inboxWatch(
      f.db,
      async (link, q) => {
        const page = { source, head: f.events.length };
        if (q?.after !== undefined)
          Object.assign(page, { after: q.after, ids: f.events.slice(q.after) });
        return {
          key: f.key,
          bot: f.bot,
          shared: "d".repeat(64),
          canReply,
          page,
        };
      },
      () => f.at,
    );
  f.watch = open(false);
  await f.enable("agent");
  const unavailable = await f.review();
  assert.equal(unavailable.toggle, undefined);
  assert.match(await f.change(unavailable.token, "reply"), /unavailable/);
  f.watch = open(true);
  const card = await f.review();
  assert.equal(card.toggle, "reply");
  const before = f.row();
  assert.match(await f.change(card.token, "reply"), /enabled/);
  assert.match(await f.change(card.token, "reply"), /unavailable/);
  assert.deepEqual(f.row(), before);
  f.watch = open(true);
  f.events.push("t_" + thread.replace("1234", "2234"));
  const hit = await f.check(1);
  assert.equal(hit.replies, true);
  assert.deepEqual(f.history(), [
    { at: f.at, kind: "reply", status: "started" },
  ]);
  hit.settle("answered");
  assert.equal(await hit.current(true), true);
  const stop = await f.review();
  assert.equal(stop.toggle, "summary");
  await f.change(stop.token, "summary");
  assert.equal(await hit.current(true), false);
  f.events.push(reply(2));
  assert.equal((await f.check(2)).replies, false);
  await f.change((await f.review()).token, "reply");
  f.events.push(reply(3));
  assert.equal((await f.check(3)).replies, true);
  assert.deepEqual(
    f.history().map((row) => [row.kind, row.status]),
    [
      ["summary", "started"],
      ["summary", "started"],
      ["reply", "completed"],
    ],
  );
  await f.change((await f.review()).token, "off");
  assert.equal(
    f.db.prepare("SELECT COUNT(*) AS n FROM inbox_replies").get().n,
    0,
  );
});

test("one approval starts direct replies only for a reviewed writable agent mailbox", async (t) => {
  for (const mode of ["agent", "notice"]) {
    const f = fixture(t);
    let canReply = true;
    const open = () =>
      inboxWatch(
        f.db,
        async (_, q) => ({
          bot: f.bot,
          key: f.key,
          shared: "d".repeat(64),
          canReply,
          page: {
            source,
            head: q?.after === undefined ? 0 : 1,
            ...(q?.after === undefined ? {} : { after: 0, ids: [post] }),
          },
        }),
        () => f.at,
      );
    f.watch = open();
    const card = await f.review();
    assert.equal(card.toggle, "reply");
    assert.match(card.text, /Watch & reply.*fixture_box\.reply/);
    canReply = false;
    if (mode === "agent") {
      assert.match(await f.change(card.token, mode), /not started/);
      assert.equal(f.row(), undefined);
      canReply = true;
      await f.enable(mode);
    } else {
      canReply = true;
      await f.change(card.token, mode);
    }
    f.watch = open();
    const hit = await f.check(1);
    assert.equal(hit.replies, mode === "agent");
    assert.equal(
      (await f.review()).toggle,
      mode === "agent" ? "summary" : undefined,
    );
  }
});

test("all-day watches receive once at 22:03, midnight and before 07:00 across restarts", async (t) => {
  for (const mode of ["agent", "notice"]) {
    const f = fixture(t);
    await f.enable(mode);
    for (const slot of [904, 1021, 1440, 1441]) {
      f.watch = f.open();
      f.at = start + slot * minute;
      f.events.push(reply(slot));
      assert(f.due());
      const hit = await f.check(slot);
      assert.equal(hit.kind, mode);
      assert.deepEqual(hit.ids, [reply(slot)]);
      assert.equal(await f.check(slot), undefined);
    }
    assert.equal(f.row().budget, 926);
    await f.change((await f.review()).token, "off");
    for (const table of ["inbox_all_day", "inbox_15s"])
      assert.equal(
        f.db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,
        0,
      );
  }
});

test("transport interruption waits for the next slot, keeps cursor and never repeats a claimed batch", async (t) => {
  const f = fixture(t);
  await f.enable("agent");
  f.events.push(reply(1));
  f.during = () => {
    throw new TemporaryRead();
  };
  for (const slot of [1, 2]) {
    assert.equal(await f.check(slot), undefined);
    assert.equal(f.row().cursor, 1);
    assert.equal(f.row().budget, 930);
    assert.equal(await f.check(slot), undefined);
  }
  f.watch = f.open();
  f.during = undefined;
  assert.deepEqual((await f.check(3)).ids, [reply(1)]);
  assert.equal(await f.check(4), undefined);
  assert.equal(f.row().budget, 929);
  assert.equal(f.reads.length, 5);
});
test("temporary loss during identity check permits stop but not a new approval", async (t) => {
  const f = fixture(t);
  await f.enable();
  f.link.main = async () => {
    throw new TemporaryRead();
  };
  assert.equal(await f.check(1), undefined);
  const card = await f.review();
  assert(card.active);
  assert.equal(card.toggle, undefined);
  assert.match(await f.change(card.token, "off"), /stopped/);
  assert.equal(f.row(), undefined);
});

test("availability and confirmations are scoped to a live grant and recent main", async (t) => {
  const f = fixture(t),
    state = () => f.watch.watchState(f.link, f.main);
  assert.equal(state().state, "off");
  await f.enable("agent");
  assert.equal(state().bot, f.bot);
  assert.equal(f.watch.watchState(f.link, "different").bot, undefined);
  f.events.push(reply(1));
  await f.check(1);
  assert.match((await f.review()).text, /Confirmed agent starts: 1\/1/);
  f.at += 91000;
  assert.equal(state().bot, undefined);
  await f.change((await f.review()).token, "off");
  assert.equal(state().state, "off");
  assert.equal(f.watch.delivery(f.link), undefined);
});

test("history contains only claimed batches, separating dispatch, launch and observed completion", async (t) => {
  const f = fixture(t);
  await f.enable("agent");
  await f.check(1);
  f.events.push(reply(1));
  f.patch = { wake: [] };
  await f.check(2);
  f.patch = undefined;
  f.events.push(reply(2));
  f.at += minute;
  await f.watch.dispatchCheck(f.link, true);
  f.at += minute;
  const hit = await f.watch.dispatchCheck(f.link);
  assert.deepEqual(f.history(), []);
  assert.ok(await hit.current(true));
  assert.ok(hit.claim());
  hit.settle("answered"); // No ACK yet.
  const first = { at: f.at, kind: "summary", status: "dispatched" };
  assert.deepEqual(f.history(), [first]);
  hit.ack();
  hit.settle("synthetic payload");
  assert.deepEqual(f.history(), [{ ...first, status: "started" }]);
  hit.settle("answered");
  hit.settle("unconfirmed");
  f.watch = f.open();
  f.events.push(reply(3));
  const next = await f.check(5);
  next.settle("unconfirmed");
  next.settle("answered");
  assert.deepEqual(f.history(), [
    { at: f.at, kind: "summary", status: "unconfirmed" },
    { ...first, status: "completed" },
  ]);
  assert.deepEqual(f.watch.delivery(f.link), { attempted: 2, acked: 2 });
  for (const field of ["session", "owner", "target"])
    assert.deepEqual(f.history({ ...f.link, [field]: "d".repeat(64) }), []);
  const stored = f.db.prepare("SELECT * FROM inbox_history").all();
  assert.equal(stored.length, 2);
  assert.doesNotMatch(
    JSON.stringify(stored),
    /fixture|synthetic|12345678-1234|a{64}/,
  );
  await f.change((await f.review()).token, "off");
  assert.deepEqual(f.history(), []);
  assert.deepEqual(f.db.prepare("SELECT * FROM inbox_history").all(), []);
});

test("legacy ACKs and reservations survive additive history migration; alerts never imply a completed run", async (t) => {
  const f = fixture(t);
  await f.enable("notice");
  f.events.push(reply(1));
  await f.check(1);
  const before = f.row();
  f.db.exec("DROP TABLE inbox_history"); // 0.3.0 schema
  f.watch = f.open();
  assert.deepEqual(f.row(), before);
  assert.deepEqual(f.watch.delivery(f.link), { attempted: 1, acked: 1 });
  assert.deepEqual(f.history(), []);
  f.events.push(reply(2));
  f.at += minute;
  const hit = await f.watch.dispatchCheck(f.link);
  assert.ok(await hit.current(true));
  assert.ok(hit.claim());
  assert.equal(hit.settle, undefined);
  const dispatched = { at: f.at, kind: "alert", status: "dispatched" };
  assert.deepEqual(f.history(), [dispatched]);
  hit.ack();
  f.watch = f.open();
  assert.deepEqual(f.history(), [{ ...dispatched, status: "accepted" }]);
  assert.deepEqual(f.watch.delivery(f.link), { attempted: 2, acked: 2 });
  f.at = before.expires;
  assert.deepEqual(f.history(), []);
});

test("only the 100 latest dispatches are browsable, without truncating watch receipts", async (t) => {
  const f = fixture(t);
  await f.enable("notice");
  for (let n = 1; n <= 101; n++) {
    f.events.push(reply(n));
    await f.check(n);
  }
  const rows = f.history();
  assert.equal(rows.length, 100);
  assert.equal(rows[0].at, f.at);
  assert.equal(rows.at(-1).at, start + 2 * minute);
  assert.deepEqual(f.watch.delivery(f.link), { attempted: 101, acked: 101 });
});
