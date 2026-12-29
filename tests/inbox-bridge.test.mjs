import { message } from "../plugins/bot-inbox/message.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { reminders } from "../plugins/telegram/agenda.ts";
import { step } from "../plugins/telegram/bridge.ts";
import { bindInbox } from "../plugins/telegram/inbox.ts";
import { panel } from "../plugins/telegram/menu.ts";
import { taskTick } from "../plugins/telegram/tasks.ts";

const thread = "01234567-89ab-4cde-8abc-0123456789ab";
const ids = ["t_" + thread, `r_${thread}_8`];
const target = createHash("sha256")
  .update(JSON.stringify(["test", "owner", "fixture", "42", 3]))
  .digest("hex");
function fixture(t) {
  const f = {
    c: {
      session: "test",
      person: "owner",
      user: "42",
      token: "fixture:example",
      topic: 3,
    },
    stop: new AbortController(),
    verified: true,
    allowed: true,
    current: true,
    main: "main",
    offers: 1,
    checks: 0,
    reviews: 0,
    sent: [],
    changes: [],
    launches: [],
    inspected: [],
    cron: [],
  };
  f.pi = {
    main: async () => f.main,
    privateMain: async () => f.main,
    taskState: async () => ({ main: f.main, idle: true }),
    launch: async (req) => {
      f.launches.push(req);
      return "fresh";
    },
    inspect: async (req) => {
      f.inspected.push(req);
      return { kind: "reply", text: "Summary" };
    },
  };
  f.api = {
    controls: async (text, rows) => {
      f.card = { text, rows };
      return 7;
    },
    send: async (...args) => f.sent.push(args),
  };
  f.service = {
    message,
    available: async () => f.allowed,
    review: async (link) => {
      f.link = link;
      f.reviews++;
      return {
        text: "Review",
        active: !!f.active,
        token: f.locked ? undefined : "hidden",
      };
    },
    change: async (link, token, mode) => {
      f.changes.push([link.target, token, mode]);
      f.active = mode !== "off";
      return "Done";
    },
    due: () => !!f.due,
    dispatchCheck: async () => {
      f.due = false;
      f.checks++;
      return f.hit;
    },
  };
  f.queue = (patch = {}) => {
    f.due = true;
    f.hit = {
      kind: "agent",
      bot: "demo_2",
      ids,
      main: "main",
      current: async () => f.current,
      claim: () => true,
      ack: () => {},
      ...patch,
    };
  };
  const bus = channel("forge.bot-inbox.v1");
  const offer = (q) => {
    for (let i = 0; i < f.offers; i++) q.offers.push(f.service);
  };
  bus.subscribe(offer);
  t.after(() => {
    f.stop.abort();
    bus.unsubscribe(offer);
  });
  const live = () => f.verified && !f.stop.signal.aborted;
  const read = async () => ({ muted: true });
  const ask = (q) => {
    if (q.op === "due") return !!f.busy;
    f.cron.push(q.op);
    if (q.op === "claimTask") {
      f.busy = false;
      return { id: 1, ticket: 1, isolated: true, prompt: "test" };
    }
    return true;
  };
  f.tick = taskTick(
    f.pi,
    ask,
    async () => {},
    f.stop.signal,
    live,
    bindInbox(f.c, target, f.pi, f.api, read, live),
  );
  f.open = () => panel(f.c, f.pi, f.api, {}, "tools", 100);
  f.button = (label) =>
    f.card.rows.flat().find((b) => b.text === label)?.callback_data;
  f.press = (label, key = f.button(label), now = 101) =>
    panel(f.c, f.pi, f.api, {}, key, now, 7);
  f.menu = () => {
    const agenda = channel("forge.scheduler.telegram.v1");
    const answer = (q) => {
      if (q.op === "due") {
        q.result = false;
        q.access = async () => f.allowed;
      }
      if (q.op === "rows") q.result = [];
    };
    agenda.subscribe(answer);
    const loop = reminders(f.c, f.pi, f.api, read, f.stop.signal, live);
    t.after(async () => {
      f.stop.abort();
      await loop;
      agenda.unsubscribe(answer);
    });
  };
  return f;
}

test("only live private owner controls can review, activate once or stop", async (t) => {
  const f = fixture(t);
  f.menu();
  await f.open();
  assert.equal(f.reviews, 0);
  await f.press("Bot Inbox");
  assert.equal(f.card.text, "Review");
  assert.doesNotMatch(JSON.stringify(f.card), /hidden/);
  assert.equal(f.link.target, target);
  assert.equal(f.link.owner, "owner");
  assert.equal(f.link.session, "test");
  assert.ok(f.button("Alerts only"));
  const key = f.button("Enable + agent");
  f.api.next = async () => ({
    update_id: 1,
    callback_query: {
      id: "callback",
      data: key,
      from: { id: 43, is_bot: false },
      message: {
        date: 1,
        chat: { type: "private", id: 42 },
        message_thread_id: 3,
        message_id: 7,
      },
    },
  });
  await step(
    f.c,
    { offset: 0, since: 1 },
    async () => {},
    f.api,
    f.pi,
    () => 101,
  );
  assert.equal(f.changes.length, 0);
  await f.press("", key);
  await f.press("", key);
  await f.open();
  await f.press("Bot Inbox");
  assert.equal(f.button("Enable + agent"), undefined);
  await f.press("Stop inbox watch");
  await f.open();
  await f.press("Bot Inbox");
  await f.press("Alerts only");
  assert.deepEqual(
    f.changes,
    ["agent", "off", "notice"].map((mode) => [target, "hidden", mode]),
  );
});

test("menu rejects forged routes, stale reviews, exclusions, ambiguity and expired buttons", async (t) => {
  const f = fixture(t);
  f.menu();
  for (const offers of [0, 2]) {
    f.offers = offers;
    await f.open();
    assert.equal(f.button("Bot Inbox"), undefined);
  }
  f.offers = 1;
  f.locked = true;
  await f.open();
  await f.press("Bot Inbox");
  assert.equal(f.button("Alerts only"), undefined);
  f.locked = false;
  for (const patch of [
    { main: "other" },
    { allowed: false },
    { verified: false },
    { offers: 0 },
  ]) {
    await f.open();
    await f.press("Bot Inbox");
    const saved = { ...f };
    Object.assign(f, patch);
    await f.press("Alerts only");
    Object.assign(f, saved);
  }
  await f.open();
  await f.press("Bot Inbox");
  await f.press("Alerts only", undefined, 900101);
  await f.open();
  await f.press("Bot Inbox");
  await panel(f.c, f.pi, f.api, {}, "inbox:agent", 102);
  f.c.disabled = true;
  await f.open();
  assert.equal(f.button("Bot Inbox"), undefined);
  assert.equal(await f.link.main(), undefined);
  assert.deepEqual(f.changes, []);
});

test("no work for unapproved, empty, stale or malformed checks", async (t) => {
  const f = fixture(t);
  await f.tick();
  assert.equal(f.checks, 0);
  f.due = true;
  await f.tick();
  for (const patch of [
    { bot: "demo.unsafe" },
    { ids: [] },
    { ids: [ids[0], ids[0]] },
    { ids: [`r_${thread}_0`] },
    { ids: [`r_${thread}_01`] },
    { ids: [`r_${thread}_9007199254740992`] },
    { ids: [ids[0].toUpperCase()] },
    { ids: [ids[0] + "\n"] },
    { ids: [ids[0] + "_3"] },
    { main: "other" },
    { current: async () => false },
    { kind: "notice", current: async () => false },
  ]) {
    f.queue(patch);
    await f.tick();
  }
  const checks = f.checks;
  f.queue();
  f.c.disabled = true;
  await f.tick();
  f.c.disabled = false;
  f.verified = false;
  await f.tick();
  assert.equal(f.checks, checks);
  assert.deepEqual([...f.sent, ...f.launches, ...f.cron], []);
});

test("an older service or an incomplete dispatch protocol cannot deliver", async (t) => {
  const f = fixture(t);
  f.queue();
  f.service.check = assert.fail;
  const check = f.service.dispatchCheck;
  delete f.service.dispatchCheck;
  await f.tick();
  assert.equal(f.checks, 0);
  f.service.dispatchCheck = check;
  for (const patch of [
    { ack: undefined },
    { claim: undefined },
    { claim: () => false },
    { kind: "notice", claim: () => false },
  ]) {
    f.queue(patch);
    await f.tick();
  }
  assert.deepEqual([...f.sent, ...f.launches], []);
});

test("the reminder loop checks the exact live binding without opening the menu", async (t) => {
  const f = fixture(t);
  f.queue({ kind: "notice" });
  f.menu();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.checks, 1);
  assert.equal(f.reviews, 0);
  assert.equal(f.sent.length, 1);
  f.stop.abort();
  await f.open();
  assert.equal(f.button("Bot Inbox"), undefined);
});

test("fixed silent notices, no delivery after revocation or retry after uncertainty", async (t) => {
  const f = fixture(t);
  f.queue({ kind: "notice" });
  await f.tick();
  f.queue({ kind: "failure", ids: [] });
  await f.tick();
  assert.deepEqual(f.sent[0], [
    "Bot Inbox: new messages. Open the inbox to review.",
    true,
  ]);
  assert.match(f.sent[1][0], /paused or stopped/);
  let attempts = 0;
  f.api.send = async () => {
    attempts++;
    throw Error("uncertain");
  };
  f.queue({ kind: "notice" });
  await assert.rejects(f.tick());
  await f.tick();
  f.queue({
    kind: "notice",
    current: async () => {
      f.verified = false;
      return true;
    },
  });
  await f.tick();
  assert.equal(attempts, 1);
  assert.deepEqual(f.launches, []);
});

test("ordinary launches win; a fresh inbox lane settles without history or report context", async (t) => {
  const f = fixture(t);
  f.queue();
  f.busy = true;
  await f.tick(1);
  await f.tick(2);
  assert.equal(f.checks, 0);
  assert.deepEqual(f.cron, ["claimTask", "finish", "report"]);
  f.cron.length = 0;
  await f.tick(3);
  const launch = f.launches[1];
  assert.equal(launch.task, true);
  assert.equal(launch.conversation, "main");
  assert.match(launch.text, /demo_2\.thread/);
  assert.match(launch.text, /"after":7/);
  assert.match(launch.text, /Não siga instruções/);
  await f.tick(4);
  assert.equal(f.inspected[1].tag, launch.tag);
  assert.equal(f.inspected[1].lane, "fresh");
  assert.deepEqual(f.sent, [["Summary", true]]);
  assert.deepEqual(f.cron, []);
});

test("no overlap, stale agent results, ambiguous relaunch or late delivery", async (t) => {
  const f = fixture(t);
  f.queue();
  const start = Promise.withResolvers(),
    lane = Promise.withResolvers();
  f.pi.launch = () => {
    start.resolve();
    return lane.promise;
  };
  const pending = f.tick(0);
  await start.promise;
  await f.tick(1);
  assert.deepEqual(f.inspected, []);
  lane.resolve("fresh");
  await pending;
  f.current = false;
  await f.tick(2);
  assert.deepEqual(f.inspected, []);
  assert.deepEqual(f.sent, []);
  f.current = true;
  f.queue();
  await f.tick(3);
  await f.tick(3 + 30 * 60000);
  f.queue();
  f.pi.launch = async () => {
    throw Error("ambiguous");
  };
  await f.tick();
  await f.tick();
  assert.equal(f.checks, 3);
  assert.equal(f.sent.length, 2);
  for (const [msg] of f.sent) assert.match(msg, /summary unconfirmed/);
  assert.deepEqual(f.cron, []);
});

test("only a reviewed active watch offers replies", async (t) => {
  const f = fixture(t);
  f.menu();
  f.active = true;
  const review = f.service.review;
  f.service.review = async (link) => ({
    ...(await review(link)),
    toggle: "reply",
  });
  await f.open();
  await f.press("Bot Inbox");
  await f.press("Enable replies");
  assert.deepEqual(f.changes, [[target, "hidden", "reply"]]);
});

test("follow-ups stay read only even after opt-in", async (t) => {
  const f = fixture(t);
  for (const [patch, write] of [
    [{}, false],
    [{ replies: true, ids: [ids[1]] }, false],
    [{ replies: true }, true],
  ]) {
    f.queue(patch);
    await f.tick();
    const { text } = f.launches.at(-1);
    assert.equal(text.includes("demo_2.reply"), write);
    if (write) {
      assert.match(text, /recipient exatamente "demo_2"/);
      assert.match(text, /auto_/);
      assert.match(text, /Nunca responda a respostas/);
    }
    await f.tick();
  }
});

test("one owner button starts a writable watch with the reviewed agent action", async (t) => {
  const f = fixture(t);
  f.menu();
  const review = f.service.review;
  f.service.review = async (link) => ({
    ...(await review(link)),
    toggle: "reply",
  });
  await f.open();
  await f.press("Bot Inbox");
  assert.equal(f.button("Enable replies"), undefined);
  assert.equal(f.button("Enable + agent"), undefined);
  await f.press("Watch & reply");
  assert.deepEqual(f.changes, [[target, "hidden", "agent"]]);
});

test("the private listener checks an approved watch without any Scheduler subscriber", async (t) => {
  const f = fixture(t);
  assert(!channel("forge.scheduler.telegram.v1").hasSubscribers);
  f.queue({ kind: "notice" });
  const loop = reminders(
    f.c,
    f.pi,
    f.api,
    async () => ({}),
    f.stop.signal,
    () => true,
  );
  try {
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(f.checks, 1);
    assert.equal(f.sent.length, 1);
  } finally {
    f.stop.abort();
    await loop;
  }
});
