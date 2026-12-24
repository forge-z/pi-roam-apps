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
  await click("Active");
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
  await click("Active");
  await click("Run");
  await click("Delete");
  await click("Delete");
  assert.match(body, /Deleted/);
  assert.equal(await q.call({ action: "list" }), "No reminders.");
  abort.abort();
  await task;
  assert.equal(await q.call({ action: "list" }), "Pairing changed.");
});

import { panel } from "../plugins/telegram/menu.ts";
import { ask } from "../plugins/telegram/agenda.ts";
function dashboard(t) {
  const agenda = openAgenda(":memory:");
  t.after(() => agenda.close());
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2026-12-20T12:00Z"),
  });
  let buttons = [],
    body = "";
  const transport = {
    controls: async (text, rows) => {
      buttons = rows.flat();
      body = text;
      return 7;
    },
    send: async () => assert.fail("unexpected send"),
  };
  const open = () => panel(cfg, pi, transport, {}, "crons", Date.now());
  const click = async (label) => {
    const b = buttons.find((b) => b.text.startsWith(label));
    assert.ok(
      b,
      `${label} missing: ${JSON.stringify(buttons.map((x) => x.text))}`,
    );
    await panel(cfg, pi, transport, {}, b.callback_data, Date.now(), 7);
  };
  const manage = (input) => ask(cfg, { op: "manage", input });
  return {
    open,
    click,
    manage,
    text: () => body,
    labels: () => buttons.map((b) => b.text),
    rows: () => ask(cfg, { op: "rows" }),
  };
}
test("Cron filters distinguish approvals, withdrawn tasks and active reminders without enabling anything", async (t) => {
  const { open, click, manage, text, labels, rows } = dashboard(t);
  manage({
    action: "propose",
    when: "daily 15:00",
    runs: 3,
    text: "Read public news",
  });
  manage({ action: "create", when: "1h", text: "Break" });
  await open();
  assert.deepEqual(labels().slice(0, 3), [
    "Active · 1",
    "Paused · 0",
    "Pending · 1",
  ]);
  await click("Pending");
  await click("#1");
  assert.match(text(), /3 run/);
  assert.ok(labels().includes("Enable AI task"));
  await click("Edit");
  assert.match(text(), /new approval/);
  assert.ok(!labels().includes("Save"));
  assert.equal(rows()[0].id, 2);
  manage({ action: "pause", id: 1 });
  await open();
  assert.ok(labels().includes("Paused · 1"));
  await click("Paused");
  await click("#1");
  assert.ok(!labels().includes("Resume"));
  assert.ok(labels().includes("Enable AI task"));
  assert.equal(rows()[1].target, null);
});
test("time edits preview first, reject stale saves, retain recurrence and pause, and cross midnight for once", async (t) => {
  const { open, click, manage, text, rows } = dashboard(t);
  manage({ action: "create", when: "weekdays 09:30", text: "Stretch" });
  manage({ action: "pause", id: 1 });
  await open();
  await click("Paused");
  await click("#1");
  await click("Edit");
  await click("+30");
  assert.match(text(), /weekdays 10:00/);
  assert.equal(rows()[0].clock, "09:30");
  manage({ action: "update", id: 1, text: "Changed" });
  await click("Save");
  assert.match(text(), /changed or removed/);
  assert.equal(rows()[0].clock, "09:30");
  await open();
  await click("Paused");
  await click("#1");
  await click("Edit");
  await click("-60");
  await click("Save");
  assert.equal(rows()[0].clock, "08:30");
  assert.equal(rows()[0].paused, 1);
  assert.equal(rows()[0].mode, "uteis");
  manage({ action: "create", when: "2026-12-20T23:45", text: "One" });
  await open();
  await click("Active");
  await click("#2");
  await click("Edit");
  await click("+30");
  assert.match(text(), /2026-12-21T00:15/);
  await click("Save");
  assert.equal(
    rows().find((r) => r.id === 2).due,
    Date.parse("2026-12-21T03:15Z"),
  );
});
test("history pages isolate bindings and items, expose no prompt and return to the selected list page", async (t) => {
  const { open, click, manage, text, labels } = dashboard(t);
  for (let i = 0; i < 9; i++)
    manage({ action: "create", text: "Hidden text", when: "daily 10:00" });
  t.mock.timers.tick(3600001);
  for (let i = 0; i < 9; i++) {
    const { ticket } = ask(cfg, { op: "claim" });
    ask(cfg, { op: "finish", ticket, ok: i !== 0 });
  }
  assert.deepEqual(
    ask({ ...cfg, person: "other" }, { op: "rows", history: true }).events,
    [],
  );
  await open();
  await click("History");
  assert.match(text(), /#9 .*sent/);
  assert.doesNotMatch(text(), /Hidden|failed/);
  await click("Next");
  assert.match(text(), /#1 .*failed/);
  await click("← Crons");
  await click("Active");
  await click("Next");
  await click("#8");
  await click("History");
  assert.match(text(), /#8 .*sent/);
  assert.doesNotMatch(text(), /#9|Hidden/);
  await click("← Cron #8");
  await click("← Active");
  assert.ok(labels().includes("← Previous"));
});

test("owner adjusts delivery for future checks without activating, editing the schedule or reviving stale approvals", async (t) => {
  const { open, click, manage, text, labels, rows } = dashboard(t);
  const literal = { action: "create", when: "1h", text: "Example" };
  assert.match(manage({ ...literal, delivery: "attention" }), /only for AI/);
  manage({ ...literal, action: "propose" });
  const [initial] = rows();
  await open();
  await click("Pending");
  await click("#1");
  await click("Delivery");
  assert.equal(rows()[0].attention, 0);
  await click("Only if needed");
  assert.equal(rows()[0].attention, 1);
  assert.equal(rows()[0].paused, 1);
  const approve = (r) =>
    ask(cfg, {
      op: "enableTask",
      id: r.id,
      isolated: true,
      snapshot: JSON.stringify(r),
      target: "main",
    });
  assert.equal(approve(initial), false);
  assert.equal(approve(rows()[0]), true);
  const active = rows()[0];
  await open();
  await click("Active");
  await click("#1");
  assert.match(text(), /Only if needed/);
  await click("Delivery");
  await click("Always deliver");
  assert.deepEqual(
    { ...rows()[0] },
    { ...active, attention: 0, deliveryRevision: 2 },
  );
  await open();
  await click("Active");
  await click("#1");
  await click("Delivery");
  manage({ action: "pause", id: 1 });
  await click("Only if needed");
  assert.match(text(), /changed or removed/);
  assert.equal(rows()[0].attention, 0);
  manage(literal);
  await open();
  await click("Active");
  await click("#2");
  assert.ok(!labels().includes("Delivery"));
});
