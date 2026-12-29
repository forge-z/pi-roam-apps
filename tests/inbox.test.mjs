import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { channel } from "node:diagnostics_channel";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inboxWatch } from "../plugins/bot-inbox/inbox.ts";
import { message } from "../plugins/bot-inbox/message.ts";
import { openAgenda } from "../plugins/scheduler/core.ts";
import { bindInbox } from "../plugins/telegram/inbox.ts";
import { panel } from "../plugins/telegram/menu.ts";
import { taskTick } from "../plugins/telegram/tasks.ts";

const first = Date.UTC(2031, 2, 10, 10); // 07:00 São Paulo
const thread = "01234567-89ab-cdef-0123-456789abcdef";
const post = `t_${thread}`;
const reply = `r_${thread}_8`;
const minute = 60000;
function pair(t, memory = false) {
  const dir = mkdtempSync(join(tmpdir(), "inbox-test-"));
  const inbox = channel("forge.bot-inbox.v1");
  const agenda = openAgenda(":memory:");
  const scope = JSON.stringify(["blue", "owner", "fixture", "1", 0]);
  const f = { now: first - minute, reads: [], signedIn: true };
  let db, service;
  const boxes = new Map();
  f.restart = () => {
    db?.close();
    db = new DatabaseSync(memory ? ":memory:" : join(dir, "inbox.sqlite"));
    service = inboxWatch(
      db,
      async ({ session }, request, signal, expected, ready) => {
        const { events, key, bot } = boxes.get(session);
        assert.ok(!signal.aborted);
        if (expected && (!f.signedIn || key !== expected)) throw Error();
        if (request === undefined) return { key, bot };
        assert.ok(await ready());
        f.reads.push([bot, request.after]);
        const source = `${bot}_${key.slice(0, 32)}`;
        const page = { source, head: events.length };
        if (request.after !== undefined) {
          assert.equal(request.source, source);
          page.after = request.after;
          page.ids = events.slice(page.after, page.after + 16);
        }
        return { bot, key, page };
      },
      () => f.now,
    );
  };
  const offer = ({ offers }) =>
    offers.push(
      Object.assign(service, { message, available: async () => true }),
    );
  f.restart();
  inbox.subscribe(offer);
  t.after(() => {
    inbox.unsubscribe(offer);
    db.close();
    agenda.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const rows = () => agenda.handle({ scope, op: "rows" }, f.now);
  agenda.handle(
    {
      scope,
      op: "manage",
      input: { action: "propose", text: "existing", when: "1h" },
    },
    f.now,
  );
  const original = rows();
  assert.equal(original.length, 1);
  f.unchanged = () => assert.deepEqual(rows(), original);
  f.box = (bot, digit) => {
    const box = {
      bot,
      key: digit.repeat(64),
      events: [post],
      turns: [],
      sent: [],
      status: "reply",
    };
    boxes.set(bot, box);
    const c = {
      session: bot,
      person: "owner",
      user: digit,
      token: "fixture:fake",
    };
    const pi = {
      main: async () => "main",
      privateMain: async () => "main",
      taskState: assert.fail,
      launch: async (q) => {
        box.turns.push(q.text);
        return "fresh";
      },
      inspect: async () => ({ kind: box.status, text: "summary" }),
    };
    const api = {
      controls: async (text, buttons) => {
        box.text = text;
        box.buttons = buttons.flat();
        return 5;
      },
      send: async (text) => box.sent.push(text),
    };
    const poll = bindInbox(
      c,
      box.key,
      pi,
      api,
      async () => ({}),
      () => true,
    );
    const tick = taskTick(
      pi,
      (q) => {
        assert.equal(q.op, "due");
        return false;
      },
      assert.fail,
      new AbortController().signal,
      () => true,
      poll,
    );
    box.tick = async (slot, seconds = 0) => {
      f.now = first + slot * minute + seconds * 1000;
      await tick(f.now);
    };
    box.press = async (label) => {
      await panel(c, pi, api, {}, "tools", f.now);
      for (const button of ["Bot Inbox", label]) {
        const token = box.buttons.find((b) => b.text === button)?.callback_data;
        assert.ok(token, button);
        await panel(c, pi, api, {}, token, f.now, 5);
      }
    };
    return box;
  };
  return f;
}

test("private menu → real watch → Telegram tick: 5,760 empty checks/day, no AI or sends", async (t) => {
  const f = pair(t, true),
    blue = f.box("blue", "1");
  await blue.press("Enable + agent");
  assert.match(blue.text, /enabled/);
  for (let i = 0; i < 1440; i++)
    for (let seconds = 0; seconds < 60; seconds += 5)
      await blue.tick(i, seconds);
  assert.equal(f.reads.length, 1 + 5760); // One baseline, then one per 15s slot.
  assert.deepEqual(f.reads[0], ["blue", undefined]);
  assert.ok(f.reads.slice(1).every(([, after]) => after === 1));
  assert.deepEqual([...blue.turns, ...blue.sent], []);
  f.unchanged();
});

test("old-thread replies and posts stay in the selected box across busy ticks and restart", async (t) => {
  const f = pair(t),
    blue = f.box("blue", "1"),
    red = f.box("red", "2");
  await blue.press("Enable + agent");
  await red.press("Alerts only");
  blue.events.push(reply);
  blue.status = "wait";
  await Promise.all([blue.tick(0), red.tick(0)]);
  assert.equal(blue.turns.length, 1);
  assert.match(blue.turns[0], /blue\.thread/);
  assert.match(blue.turns[0], /"after":7/);
  assert.deepEqual([...red.sent, ...red.turns], []);
  red.events.push(reply);
  blue.events.push(`t_${thread.replace(/^0/, "1")}`);
  await blue.tick(1);
  assert.deepEqual(f.reads.at(-1), ["blue", 2]);
  await red.tick(1);
  assert.equal(red.sent.length, 1);
  assert.equal(red.turns.length, 0);
  blue.status = "reply";
  await blue.tick(1, 10);
  assert.deepEqual(blue.sent, ["summary"]);
  f.restart();
  await blue.tick(2);
  assert.deepEqual(f.reads.at(-1), ["blue", 2]);
  assert.equal(blue.turns.length, 2);
  assert.doesNotMatch(blue.turns[1], /"after":7/);
  await blue.press("Stop inbox watch");
  const count = f.reads.length;
  await blue.tick(2, 5);
  await blue.tick(3);
  assert.equal(f.reads.length, count);
  assert.deepEqual(blue.sent, ["summary"]);
  await red.tick(3);
  assert.equal(red.sent.length, 1);
  f.unchanged();
});

test("withdrawn sign-in suppresses even an already reserved report", async (t) => {
  const f = pair(t),
    blue = f.box("blue", "1");
  await blue.press("Enable + agent");
  blue.events.push(reply);
  await blue.tick(0);
  f.signedIn = false;
  await blue.tick(0, 5);
  f.signedIn = true;
  await blue.tick(1);
  assert.deepEqual(blue.sent, []);
  assert.equal(blue.turns.length, 1);
  assert.equal(f.reads.length, 2);
  f.unchanged();
});
