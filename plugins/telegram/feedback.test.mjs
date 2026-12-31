import assert from "node:assert/strict";
import { privateMessage } from "./fixtures.mjs";
import { test } from "node:test";
import { startTyping, feedback, Targets } from "./feedback.ts";
import { transport } from "./transport.ts";
import { step } from "./bridge.ts";
test("typing pulses immediately, does not overlap and is stopped", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { promise, resolve } = Promise.withResolvers();
  const signals = [];
  const stop = startTyping((signal) => {
    signals.push(signal);
    return promise;
  }, 10);
  assert.equal(signals.length, 1);
  t.mock.timers.tick(30);
  assert.equal(signals.length, 1);
  resolve();
  await promise;
  t.mock.timers.tick(10);
  assert.equal(signals.length, 2);
  stop();
  assert.ok(signals[1].aborted);
  // Finish the in-flight pulse so its busy guard cannot hide a stray tick.
  await promise;
  t.mock.timers.tick(25);
  assert.equal(signals.length, 2);
});
test("keep literal replies and questions as text", () => {
  assert.equal(feedback("ok", "Apenas responda ok"), undefined);
  assert.equal(feedback("ok", "Tudo certo?"), undefined);
  assert.equal(feedback("👍\nFeito", "Obrigado"), undefined);
  assert.equal(feedback("OK, confira os detalhes.", "Valeu"), undefined);
});
test("only a complete acknowledgement or a single emoji can replace a reply", () => {
  for (const reply of [" OK! ", "Entendi.", "beleza", "Combinado!"])
    assert.equal(feedback(reply, "Valeu"), "👍", reply);
  assert.equal(feedback("❤️", "Obrigado"), "❤️");
});
const c = {
  session: "s",
  person: "owner",
  user: "42",
  topic: 3,
  token: "12345:fake",
};
const message = privateMessage(120, "Valeu", {
  message_id: 20,
  message_thread_id: 3,
});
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
      inspect: async () => ({ kind: "reply", text: "ok" }),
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
      assert.equal(calls[2].body.disable_notification, false);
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
for (const [mode, answer = "Full answer", expected = []] of [
  ["normal"],
  ["batch"],
  ["muted"],
  ["quiet"],
  ["off"],
  ["legacy on"],
  ["recovery"],
  ["wrong topic"],
  ["first line", "👍\nFull answer"],
  ["ack", "ok", [[20, "👍"]]],
  ["batch ack", "Entendi.", [[21, "👍"]]],
  ["rejected", "OK!", [[20, "👍"]]],
])
  test("no pending reaction: " + mode, async () => {
    const reactions = [],
      sent = [];
    let state = { since: 1, offset: 0, muted: mode === "muted" },
      waiting = true;
    const update = {
      update_id: 6,
      message:
        mode === "wrong topic" ? { ...message, message_thread_id: 4 } : message,
    };
    if (mode.startsWith("batch"))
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
              text: answer,
            },
    };
    const cfg = {
      ...c,
      ...(mode === "quiet" ? { quiet: { zone: "UTC", start: 0, end: 3 } } : {}),
      ...(mode === "off" ? { receipts: false } : {}),
      ...(mode === "legacy on" ? { receipts: true } : {}),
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
      assert.deepEqual(reactions, expected);
      return;
    }
    await turn.poll();
    if (mode === "recovery") turn = await begin();
    await turn.poll();
    assert.deepEqual(reactions, []);
    assert.deepEqual(sent, []);
    waiting = false;
    await turn.poll();
    assert.deepEqual(reactions, expected);
    const reacted = mode === "ack" || mode === "batch ack";
    assert.deepEqual(sent, reacted ? [] : [answer]);
    assert.equal(
      state.delivery,
      reacted
        ? "reacted"
        : ["muted", "quiet"].includes(mode)
          ? "sent-silent"
          : "sent",
    );
  });
