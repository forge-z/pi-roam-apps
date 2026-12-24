import test from "node:test";
import assert from "node:assert/strict";
import { receive, settle } from "./routing.ts";
const b = {
  session: "s",
  conversation: "c",
  user: "u",
  bot: "bot",
  chat: "chat",
  topic: 1,
};
const telegram = {
  channel: "telegram",
  privateChat: true,
  user: b.user,
  chat: b.chat,
  bot: b.bot,
  topic: 1,
};
const turn = { session: "s", conversation: "c", entry: 10, origin: telegram };
const answer = { session: "s", conversation: "c", input: 10, final: true };
const pending = receive(b, {}, turn);
test("only verified private peer, correct topic and conversation", () => {
  for (const patch of [
    { privateChat: false },
    { chat: "x" },
    { user: "y" },
    { bot: "z" },
    { topic: 2 },
  ])
    assert.deepEqual(
      receive(b, {}, { ...turn, origin: { ...telegram, ...patch } }),
      {},
    );
  assert.deepEqual(receive(b, {}, { ...turn, session: "other" }), {});
  assert.deepEqual(receive(b, {}, { ...turn, conversation: "other" }), {});
});
test("web conversation never mirrored, including delayed answers", () => {
  const web = receive(b, pending, {
    ...turn,
    entry: 11,
    origin: { channel: "roam" },
  });
  assert.equal(settle(b, web, answer).action, "ignore");
  assert.equal(settle(b, web, { ...answer, input: 11 }).action, "roam-only");
  assert.equal(receive(b, web, turn), web);
});
test("telegram resumes on new input; no partial, duplicate or unrelated sends", () => {
  const web = receive(b, pending, {
    ...turn,
    entry: 11,
    origin: { channel: "roam" },
  });
  const state = receive(b, web, { ...turn, entry: 12 });
  const a = { ...answer, input: 12 };
  for (const patch of [
    { final: false },
    { conversation: "other" },
    { input: 11 },
  ])
    assert.equal(settle(b, state, { ...a, ...patch }).action, "ignore");
  const r = settle(b, state, a);
  assert.equal(r.action, "telegram");
  assert.equal(r.message_thread_id, 1);
  assert.equal(settle(b, r.state, a).action, "ignore");
});
