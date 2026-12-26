import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { questions } from "./questions.ts";
function fixture(t) {
  const cfg = {
    session: "session",
    person: "owner",
    user: "42",
    token: "123:test",
    topic: 4,
  };
  const bus = channel("forge.ask.telegram.v1");
  let available = true;
  const results = [];
  const offer = (d) => {
    assert.equal(d.token, undefined);
    if (!available || d.update !== 12) return;
    available = false;
    d.offers.push({
      card: {
        language: "en",
        question: "Which?",
        choices: ["First", "Second"],
      },
      open: () => !results.length,
      finish: (i) => results.push(i),
    });
  };
  bus.subscribe(offer);
  t.after(() => bus.unsubscribe(offer));
  const seen = [],
    acks = [],
    removed = [];
  let page = [];
  const api = {
    controls: async (text, rows) => {
      seen.push(rows);
      return 88;
    },
    acknowledge: async (id) => acks.push(id),
    clearProgress: async (id) => removed.push(id),
    peek: async (n) => {
      assert.equal(n, 12);
      return page;
    },
  };
  const pi = { privateMain: async () => "1" };
  const poll = questions(cfg, api, pi, "1", 12, 13);
  const callback = (fields = {}, message = {}, id = 14) => ({
    update_id: id,
    callback_query: {
      id: "tap",
      data: seen[0][1][0].callback_data,
      from: { id: 42, is_bot: false },
      message: {
        message_id: 88,
        message_thread_id: 4,
        chat: { type: "private", id: 42 },
        ...message,
      },
      ...fields,
    },
  });
  return {
    api,
    pi,
    seen,
    acks,
    removed,
    results,
    poll,
    callback,
    peek: async (items) => {
      page = items;
      await poll.tick();
    },
  };
}
test("only a matching private chat, user, topic, card, token and current main can answer", async (t) => {
  const f = fixture(t);
  await f.poll.tick();
  const c = f.callback;
  assert.equal(f.seen.length, 1);
  assert.match(f.seen[0][1][0].callback_data, /^q:[0-9a-f-]{36}$/);
  await f.peek([
    c({}, {}, 13),
    c({ from: { id: 42, is_bot: true } }),
    c({ from: { id: 7, is_bot: false } }),
    c({ data: "a:other" }),
    c({}, { message_id: 87 }),
    c({}, { message_thread_id: 3 }),
    c({}, { chat: { id: 42, type: "group" } }),
    c({}, { chat: { id: 7, type: "private" } }),
  ]);
  assert.deepEqual(f.results, []);
  f.pi.privateMain = async () => "2";
  await f.peek([c()]);
  assert.deepEqual(f.results, []);
  f.pi.privateMain = async () => "1";
  await f.peek([c(), c()]);
  await f.peek([c()]);
  assert.deepEqual(f.results, [1]);
  assert.deepEqual(f.acks, ["tap"]);
  assert.deepEqual(f.removed, [88]);
});
test("ambiguous dispatch is not attempted again", async (t) => {
  const f = fixture(t);
  let sends = 0;
  f.api.controls = async () => {
    sends++;
    throw Error("ambiguous");
  };
  await assert.rejects(f.poll.tick());
  await f.poll.tick();
  assert.equal(sends, 1);
  assert.deepEqual(f.results, []);
});
test("a web selection makes the Telegram card stale", async (t) => {
  const f = fixture(t);
  await f.poll.tick();
  f.results.push(0);
  await f.peek([f.callback()]);
  assert.deepEqual(f.results, [0]);
  assert.deepEqual(f.removed, [88]);
  assert.deepEqual(f.acks, []);
});
test("failed callback reads respect backoff without a replacement card", async (t) => {
  const f = fixture(t);
  await f.poll.tick();
  let reads = 0;
  f.api.peek = async () => {
    reads++;
    throw { delay: 20 };
  };
  await f.poll.tick();
  await f.poll.tick();
  assert.equal(reads, 1);
  assert.equal(f.seen.length, 1);
  assert.deepEqual(f.results, []);
});
