import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { reminders, ask } from "../plugins/telegram/agenda.ts";
import { press } from "./fixtures/cron.mjs";
import { openAgenda } from "../plugins/scheduler/core.ts";
test("paired Telegram inline approvals use real SQLite, one-shot buttons and exact private callbacks", async (t) => {
  const db = openAgenda(":memory:");
  const c = {
    session: "fixture",
    person: "owner",
    token: "fixture",
    user: "42",
    topic: 7,
  };
  const cards = [],
    edits = [],
    stop = new AbortController();
  let main = "primary",
    live = true,
    fail = false;
  const pi = {
    main: async () => main,
    taskState: async () => ({ main, idle: false }),
  };
  const api = {
    send: async () => {},
    controls: async (text, rows, id) => {
      if (fail) throw Error();
      if (id) {
        edits.push({ text, rows, id });
        return id;
      }
      cards.push({ text, rows });
      return cards.length;
    },
  };
  const loop = reminders(
    c,
    pi,
    api,
    async () => ({}),
    stop.signal,
    () => live,
  );
  t.after(async () => {
    stop.abort();
    await loop;
    db.close();
  });
  const q = { session: c.session };
  channel("forge.telegram.scheduler.v1").publish(q);
  const propose = (patch = {}) =>
    q.call({
      action: "propose",
      text: "Resumo das notícias",
      when: "daily 08:00",
      runs: 4,
      language: "pt-BR",
      ...patch,
    });
  const click = async (
    id,
    { button = 0, from = 42, topic = 7, at = Date.now(), source = id } = {},
  ) => {
    const data = cards[source - 1].rows[0][button].callback_data;
    await press(c, pi, api, { data, from, message: id, topic }, () => at);
  };
  const rows = () => ask(c, { op: "rows" });
  const item = (id) => rows().find((r) => r.id === id);
  assert.match(await propose(), /review sent/);
  assert.match(cards[0].text, /só no histórico/);
  assert.match(
    cards[0].text,
    /Resumo das notícias.*Todos os dias · 08:00 · America\/Sao_Paulo.*4×/s,
  );
  assert.deepEqual(
    cards[0].rows[0].map((b) => b.text),
    ["✅ Ativar", "❌ Cancelar"],
  );
  await propose({ language: "en" });
  assert.match(cards[1].text, /Activate/);
  await click(1, { from: 43 });
  await click(1, { topic: 8 });
  await click(1, { source: 2 });
  assert.ok(item(1).paused);
  await click(2, { button: 1 });
  assert.equal(item(2), undefined);
  await click(1);
  assert.equal(item(1).target, main);
  assert.deepEqual(edits.at(-1).rows, []);
  await click(1, { button: 1 });
  assert.equal(item(1).paused, 0);
  await propose();
  main = "other";
  await click(3);
  assert.ok(item(3).paused);
  main = "primary";
  await propose();
  await click(4, { at: Date.now() + 901000 });
  assert.ok(item(4).paused);
  await propose();
  live = false;
  await click(5);
  assert.ok(item(5).paused);
  live = true;
  await propose();
  ask(c, { op: "manage", input: { action: "pause", id: 6 } });
  await click(6);
  assert.ok(item(6).paused);
  fail = true;
  assert.match(await propose(), /\/menu/);
  assert.ok(item(7).paused);
  fail = false;
  await q.call({ action: "create", text: "Literal", when: "1h" });
  assert.equal(cards.length, 6);
  assert.equal(item(8).paused, 0);
  pi.launch = async () => assert.fail("approval must not execute immediately");
  await propose();
  assert.match(cards[6].text, /Conversa separada/);
  await click(7);
  assert.equal(item(9).target, "isolated:" + main);
  await propose();
  delete pi.launch;
  await click(8);
  assert.equal(item(10).paused, 1);
  pi.launch = async () => assert.fail("no launch before the approved slot");
  await propose({ when: "daily 07:00-22:00/30m", runs: 930 });
  assert.match(
    cards[8].text,
    /Todos os dias · 07:00-22:00 · a cada 30 min · até 31\/dia.*930 execuções no total.*Conversa separada/s,
  );
  assert.equal(item(11).paused, 1);
  await click(9);
  assert.equal(item(11).target, "isolated:" + main);
  assert.equal(item(11).remaining, 930);
  await propose({ when: "daily 08:00-09:00/20m", runs: 4 });
  assert.match(
    cards[9].text,
    /a cada 20 min · até 4\/dia.*4 execuções no total/s,
  );
  assert.equal(item(12).paused, 1);
});
