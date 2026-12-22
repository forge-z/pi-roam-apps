import test from "node:test";
import assert from "node:assert/strict";
import { openAgenda } from "../plugins/scheduler/core.ts";
import { step } from "../plugins/telegram/bridge.ts";
import { deliver } from "../plugins/telegram/agenda.ts";
const cfg = {
  person: "test",
  session: "test",
  token: "123456:synthetic",
  user: "42",
};
const pi = { main: async () => "main" };
const read = async () => ({ offset: 0, since: 0, muted: true });
const signal = new AbortController().signal;
const sent = [];
const api = { send: async (...args) => sent.push(args) };
async function input(id, text, user = 42) {
  const message = {
    date: 100,
    from: { id: user, is_bot: false },
    chat: { type: "private", id: user },
    text,
  };
  await step(
    cfg,
    await read(),
    async () => {},
    { ...api, next: async () => ({ update_id: id, message }) },
    pi,
  );
}
test("private commands → isolated queue → muted Telegram delivery without model", async (t) => {
  const a = openAgenda(":memory:");
  t.after(() => a.close());
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-20T12:00Z"),
  });
  await input(10, "/agenda em 1m unauthorized", 99);
  assert.equal(sent.length, 0);
  await input(11, "/agenda em 1m Pausa");
  assert.match(sent[0][0], /Created/);
  t.mock.timers.tick(61000);
  await deliver({ ...cfg, person: "another" }, pi, api, read, signal);
  await assert.rejects(
    deliver(
      cfg,
      {
        main: async () => {
          throw Error("denied");
        },
      },
      api,
      read,
      signal,
    ),
  );
  assert.equal(sent.length, 1);
  await deliver(cfg, pi, api, read, signal);
  await deliver(cfg, pi, api, read, signal);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1], ["⏰ Reminder #1\nPausa", true]);
  await input(12, "/agenda historico");
  assert.match(sent[2][0], /sent/);
  await input(13, "/agenda em 1m Falha");
  t.mock.timers.tick(61000);
  await assert.rejects(
    deliver(
      cfg,
      pi,
      {
        send: async () => {
          throw Error("offline");
        },
      },
      read,
      signal,
    ),
  );
  await deliver(cfg, pi, api, read, signal);
  assert.equal(sent.length, 4);
  await input(14, "/agenda historico");
  assert.match(sent[4][0], /failed/);
});
test("verified binding exposes agent operations only to its session; buttons require fresh confirmation", async (t) => {
  const { channel } = await import("node:diagnostics_channel");
  const { reminders } = await import("../plugins/telegram/agenda.ts");
  const a = openAgenda(":memory:");
  const abort = new AbortController();
  const task = reminders(cfg, pi, api, read, abort.signal);
  t.after(async () => {
    abort.abort();
    await task;
    a.close();
  });
  const bus = channel("forge.telegram.scheduler.v1");
  const other = { session: "other" };
  bus.publish(other);
  assert.equal(other.call, undefined);
  const q = { session: "test" };
  bus.publish(q);
  assert.match(
    await q.call({ action: "create", when: "daily 08:00", text: "Walk" }),
    /Created/,
  );
  let update,
    n = 1,
    buttons,
    body;
  const transport = {
    next: async () => update,
    controls: async (text, rows) => {
      buttons = rows.flat();
      body = text;
      return 9;
    },
    send: async () => {
      throw Error("unexpected send");
    },
  };
  const message = {
    message_id: 9,
    date: 1,
    chat: { type: "private", id: 42 },
    from: { is_bot: false, id: 42 },
    text: "/menu",
  };
  async function click(label) {
    const data = label
      ? buttons.find((b) => b.text.includes(label)).callback_data
      : null;
    update = {
      update_id: n++,
      ...(data
        ? { callback_query: { message, id: "cb", data, from: message.from } }
        : { message }),
    };
    await step(cfg, await read(), async () => {}, transport, pi);
  }
  await click();
  await click("Tools");
  await click("Crons");
  await click("Walk");
  await click("Pause");
  assert.match(body, /Paused/);
  await click("Resume");
  await click("Delete");
  assert.match(body, /Delete/);
  await q.call({ action: "update", id: 1, text: "Run" });
  await click("Delete");
  assert.match(body, /changed/);
  await click("Crons");
  await click("Run");
  await click("Delete");
  await click("Delete");
  assert.match(body, /Deleted/);
  assert.equal(await q.call({ action: "list" }), "No reminders.");
  abort.abort();
  await task;
  assert.equal(await q.call({ action: "list" }), "Pairing changed.");
});
