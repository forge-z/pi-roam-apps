import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { startTyping, feedback, Targets } from "./feedback.ts";
import { transport } from "./transport.ts";
import { step } from "./bridge.ts";
test("typing pulses immediately, does not overlap and is stopped", async () => {
  let calls = 0,
    signal;
  let release;
  const block = new Promise((r) => (release = r));
  const stop = startTyping(async (s) => {
    signal = s;
    calls++;
    await block;
  }, 10);
  assert.equal(calls, 1);
  await sleep(30);
  assert.equal(calls, 1);
  release();
  await sleep(30);
  stop();
  const total = calls;
  assert.ok(total >= 2);
  assert.ok(signal.aborted);
  await sleep(25);
  assert.equal(calls, total);
});
test("keep literal replies and questions as text", () => {
  assert.equal(feedback("ok", "Apenas responda ok"), undefined);
  assert.equal(feedback("ok", "Tudo certo?"), undefined);
  assert.deepEqual(feedback("👍\nFeito", "Obrigado"), {
    emoji: "👍",
    rest: "Feito",
  });
  assert.equal(feedback("Entendi.", "Valeu").emoji, "👍");
});
const c = {
  session: "s",
  person: "owner",
  user: "42",
  topic: 3,
  token: "12345:fake",
};
const message = {
  message_id: 20,
  chat: { type: "private", id: 42 },
  from: { id: 42, is_bot: false },
  date: 120,
  text: "Valeu",
  message_thread_id: 3,
};
const reaction = {
  chat: message.chat,
  user: message.from,
  date: 123,
  message_id: 99,
  old_reaction: [],
  new_reaction: [{ type: "emoji", emoji: "❤️" }],
};
test("incoming reactions require a recent bot target, allowlisted sender and added emoji", () => {
  const t = new Targets();
  assert.equal(t.find(reaction, "42"), undefined);
  t.add(99, "main", "Hello");
  assert.match(t.find(reaction, "42").text, /Hello/);
  for (const delta of [
    { user: undefined },
    { user: { id: 1, is_bot: false } },
    { old_reaction: reaction.new_reaction },
    { new_reaction: [] },
    { new_reaction: [{ type: "emoji", emoji: "bad" }] },
  ])
    assert.equal(t.find({ ...reaction, ...delta }, "42"), undefined);
});
for (const ok of [true, false])
  test(`native reaction with text fallback: success=${ok}`, async () => {
    const calls = [];
    const api = transport(
      c,
      new AbortController().signal,
      async (url, opts) => {
        const method = url.split("/").at(-1);
        const body = JSON.parse(opts.body);
        calls.push({ method, body });
        if (method === "getUpdates")
          return Response.json({
            ok: true,
            result: [{ update_id: 6, message }],
          });
        if (method === "setMessageReaction")
          return Response.json({ ok, result: ok, error_code: 400 });
        return Response.json({ ok: true, result: { message_id: 99 } });
      },
    );
    const pi = {
      main: async () => "1",
      send: async () => {},
      inspect: async () => ({ kind: "reply", text: "ok", present: true }),
    };
    const pending = await step(
      c,
      { offset: 0, since: 1 },
      async () => {},
      api,
      pi,
    );
    await pending.poll();
    assert.equal(calls[1].method, "setMessageReaction");
    assert.equal(calls[1].body.message_id, 20);
    assert.equal(calls[1].body.reaction[0].emoji, "👍");
    assert.equal(calls.length, ok ? 2 : 3);
    if (!ok) {
      assert.equal(calls[2].body.text, "ok");
      assert.equal(calls[2].body.disable_notification, true);
    }
  });
test("reaction event goes to the same conversation, never a different main", async () => {
  const targets = new Targets();
  targets.add(99, "1", "Test");
  const api = {
    targets,
    next: async () => ({ update_id: 7, message_reaction: reaction }),
  };
  let text;
  const pi = {
    main: async () => "2",
    send: async (req) => {
      text = req.text;
    },
  };
  await step(c, { offset: 0, since: 1 }, async () => {}, api, pi);
  assert.equal(text, undefined);
  pi.main = async () => "1";
  await step(c, { offset: 0, since: 1 }, async () => {}, api, pi);
  assert.match(text, /❤️/);
});
for (const mode of [
  "normal",
  "batch",
  "rejected",
  "muted",
  "quiet",
  "off",
  "recovery",
  "wrong topic",
  "ack",
])
  test("seen receipt: " + mode, async () => {
    const reactions = [],
      sent = [];
    let state = { since: 1, offset: 0, muted: mode === "muted" },
      waiting = true;
    const update = {
      update_id: 6,
      message:
        mode === "wrong topic" ? { ...message, message_thread_id: 4 } : message,
    };
    if (mode === "batch")
      update.following = [
        { update_id: 7, message: { ...message, message_id: 21 } },
      ];
    const api = {
      next: async () => update,
      react: async (id, emoji) => {
        reactions.push([id, emoji]);
        if (mode === "rejected") throw Error();
        return true;
      },
      send: async (text) => sent.push(text),
    };
    const pi = {
      main: async () => "main",
      send: async () => {},
      inspect: async () =>
        waiting
          ? { kind: "wait" }
          : {
              kind: "reply",
              text: mode === "ack" ? "ok" : "Full answer",
              present: false,
            },
    };
    const cfg = {
      ...c,
      ...(mode === "quiet" ? { quiet: { zone: "UTC", start: 0, end: 3 } } : {}),
      ...(mode === "off" ? { receipts: false } : {}),
    };
    const begin = () =>
      step(
        cfg,
        state,
        async (s) => {
          state = s;
        },
        api,
        pi,
        () => 1000,
      );
    let turn = await begin();
    if (mode === "wrong topic") {
      assert.equal(turn, undefined);
      assert.deepEqual(reactions, []);
      return;
    }
    await turn.poll();
    if (mode === "recovery") turn = await begin();
    await turn.poll();
    waiting = false;
    await turn.poll();
    assert.deepEqual(
      reactions,
      mode === "ack"
        ? [
            [20, "👀"],
            [20, "👍"],
          ]
        : ["muted", "quiet", "off"].includes(mode)
          ? []
          : [[mode === "batch" ? 21 : 20, "👀"]],
    );
    assert.deepEqual(sent, mode === "ack" ? [] : ["Full answer"]);
  });
