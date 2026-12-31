import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import {
  inboxWatch,
  TemporaryRead,
  recentBatches,
} from "../plugins/bot-inbox/inbox.ts";
import { message } from "../plugins/bot-inbox/message.ts";
import { bindInbox, inboxBus } from "../plugins/telegram/inbox.ts";
import { taskTick } from "../plugins/telegram/tasks.ts";

const event = (n) => `r_12345678-1234-4123-8456-123456789abc_${n}`;
const slot = 15000;
async function fixture(t, mode) {
  const dir = mkdtempSync(join(tmpdir(), "inbox-ack-"));
  const link = {
    session: "fixture",
    owner: "owner",
    target: "a".repeat(64),
    main: async () => "main",
  };
  const c = {
    session: link.session,
    person: link.owner,
    token: "fixture:test",
    user: "42",
  };
  const f = {
    at: Date.UTC(2032, 0, 2, 12),
    link,
    events: [],
    reads: [],
    effects: [],
    lane: "fresh",
  };
  async function probe(_, request, signal, expected) {
    const identity = { bot: "demo", key: "b".repeat(64) };
    if (request === undefined) {
      if (expected && f.blocked) throw new TemporaryRead();
      return identity;
    }
    const page = { source: "demo_" + "c".repeat(32), head: f.events.length };
    const { after } = request;
    if (after !== undefined) {
      f.reads.push(after);
      Object.assign(page, { after, ids: f.events.slice(after) });
      if (f.wake) page.wake = f.wake;
    }
    return { ...identity, page };
  }
  f.status = () => f.watch.delivery(link);
  f.state = () => [
    ...Object.values(
      f.db
        .prepare(
          "SELECT cursor,budget,(SELECT count(*) FROM inbox_seen) FROM inbox_watch",
        )
        .get(),
    ),
    f.status(),
  ];
  function effect(text) {
    f.effects.push({ text, before: f.state() });
    if (f.uncertain) throw Error("uncertain");
  }
  const pi = {
    privateMain: link.main,
    taskState: assert.fail,
    inspect: async () => ({ kind: "reply", text: "Synthetic response" }),
    launch: async ({ text }) => {
      effect(text);
      return f.lane;
    },
  };
  const api = { send: async (text) => effect(text) };
  const offer = ({ offers }) => offers.push(f.watch);
  inboxBus.subscribe(offer);
  t.after(() => {
    inboxBus.unsubscribe(offer);
    f.db.close();
    rmSync(dir, { recursive: true });
  });
  f.restart = () => {
    f.db?.close();
    f.db = new DatabaseSync(join(dir, "inbox.sqlite"));
    f.watch = {
      ...inboxWatch(f.db, probe, () => f.at),
      message,
      available: async () => true,
    };
    f.poll = bindInbox(
      c,
      link.target,
      pi,
      api,
      async () => ({}),
      () => true,
    );
    f.tick = taskTick(
      pi,
      () => false,
      assert.fail,
      new AbortController().signal,
      () => true,
      f.poll,
    );
  };
  f.restart();
  const { token } = await f.watch.review(link);
  assert.match(await f.watch.change(link, token, mode), /enabled/);
  f.at += 60000;
  f.events.push(event(1));
  return f;
}

for (const mode of ["notice", "agent"]) {
  test(`${mode}: pre-dispatch loss and busy slots recover; ACK only after success survives restart`, async (t) => {
    const f = await fixture(t, mode);
    if (mode === "notice") f.wake = []; // Alerts never filter agent-only metadata.
    f.blocked = true;
    await f.tick();
    f.restart();
    f.blocked = false;
    await f.tick();
    f.at += slot;
    await f.poll(true);
    assert.deepEqual(f.reads, [0, 0]);
    assert.deepEqual(f.effects, []);
    assert.deepEqual(f.state(), [0, 930, 0, { attempted: 0, acked: 0 }]);
    f.at += slot;
    await f.tick();
    assert.deepEqual(f.effects[0].before, [
      1,
      929,
      1,
      { attempted: 1, acked: 0 },
    ]);
    f.restart();
    f.at += slot;
    await f.tick();
    assert.equal(f.effects.length, 1);
    assert.deepEqual(f.reads, [0, 0, 0, 1]);
    assert.deepEqual(f.status(), { attempted: 1, acked: 1 });
    assert.equal(f.watch.delivery({ ...f.link, owner: "other" }), undefined);
  });
  test(`${mode}: an uncertain send or invalid launch is never ACKed or retried`, async (t) => {
    const f = await fixture(t, mode);
    if (mode === "notice") {
      f.uncertain = true;
      await assert.rejects(f.tick(), /uncertain/);
    } else {
      f.lane = "main";
      await f.tick();
      assert.match(f.effects[1].text, /summary unconfirmed/);
    }
    f.restart();
    f.at += slot;
    await f.tick();
    assert.deepEqual(f.reads, [0, 1]);
    assert.deepEqual(f.status(), { attempted: 1, acked: 0 });
    assert.equal(f.effects.length, mode === "notice" ? 1 : 2);
  });
}

test("claim requires current authorization and slot; crash before ACK never replays", async (t) => {
  const f = await fixture(t, "agent");
  const first = await f.watch.dispatchCheck(f.link);
  assert.equal(first.claim(), false);
  assert.ok(await first.current(true));
  f.at += slot;
  assert.equal(first.claim(), false);
  const next = await f.watch.dispatchCheck(f.link);
  assert.ok(await next.current(true));
  assert.equal(next.claim(), true);
  assert.equal(next.claim(), false);
  f.restart();
  f.at += slot;
  await f.tick();
  assert.deepEqual(f.effects, []);
  assert.deepEqual(f.state(), [1, 929, 1, { attempted: 1, acked: 0 }]);
});

test("a failed dispatch write rolls back cursor, hashes and budget without sending", async (t) => {
  const f = await fixture(t, "notice");
  f.db.exec(`CREATE TEMP TRIGGER interrupt BEFORE INSERT ON inbox_dispatch
    BEGIN SELECT RAISE(ABORT,'synthetic'); END`);
  await assert.rejects(f.tick(), /synthetic/);
  assert.deepEqual(f.effects, []);
  assert.deepEqual(f.state(), [0, 930, 0, { attempted: 0, acked: 0 }]);
  f.restart();
  f.at += slot;
  await f.tick();
  assert.deepEqual(f.status(), { attempted: 1, acked: 1 });
});

test("a busy invalid read stops checks with one generic warning, not a batch", async (t) => {
  const f = await fixture(t, "agent");
  f.events[0] = "invalid";
  await f.poll(true);
  f.at += slot;
  await f.tick();
  assert.equal(f.effects.length, 1);
  assert.match(f.effects[0].text, /paused or stopped/);
  assert.deepEqual(f.state(), [0, 930, 0, { attempted: 0, acked: 0 }]);
});

test("stop after preflight invalidates the pending claim", async (t) => {
  const f = await fixture(t, "agent");
  const hit = await f.watch.dispatchCheck(f.link);
  assert.ok(await hit.current(true));
  const { token } = await f.watch.review(f.link);
  await f.watch.change(f.link, token, "off");
  assert.equal(hit.claim(), false);
  assert.equal(f.status(), undefined);
});

test("agent skips quiet pages free, launches only selected items and consumes the full prefix", async (t) => {
  const f = await fixture(t, "agent");
  f.wake = [];
  await f.tick();
  assert.deepEqual(f.state(), [1, 930, 1, { attempted: 0, acked: 0 }]);
  f.events.push(event(2), event(3));
  f.wake = [event(3)];
  f.at += slot;
  await f.tick();
  assert.equal(f.effects.length, 1);
  assert.match(f.effects[0].text, /"seq":3/);
  assert.doesNotMatch(f.effects[0].text, /"seq":2/);
  assert.deepEqual(f.state(), [3, 929, 3, { attempted: 1, acked: 1 }]);
});

test("Inbox history follows actual Telegram bridge settlement, not just ACK", async (t) => {
  const f = await fixture(t, "agent");
  const read = () =>
    recentBatches(f.db, f.link, f.at).map((row) => ({ ...row }));
  const entry = { at: f.at, kind: "summary", status: "started" };
  await f.tick(f.at);
  assert.deepEqual(read(), [entry]);
  await f.tick(f.at + 1);
  assert.deepEqual(read(), [{ ...entry, status: "completed" }]);
  assert.deepEqual(
    recentBatches(f.db, { ...f.link, target: "c".repeat(64) }, f.at),
    [],
  );
  f.restart();
  f.at += slot;
  await f.tick(f.at);
  assert.deepEqual(read(), [{ ...entry, status: "completed" }]);
  assert.deepEqual(f.status(), { attempted: 1, acked: 1 });
});
