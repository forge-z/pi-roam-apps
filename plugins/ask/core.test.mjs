import test from "node:test";
import assert from "node:assert/strict";
import { valid, pending, telegram } from "./core.ts";
const card = {
  question: "Pick?",
  choices: ["A", "B"],
  language: "en",
  id: "example",
  main: "1",
};
test("reject ambiguous or deceptive labels and unsupported counts", () => {
  assert.ok(valid(card));
  for (const choices of [
    ["x"],
    ["a", "b", "c", "d", "e", "f"],
    ["", "b"],
    [" a", "b"],
    ["a", "Ａ"],
    ["\u200b", "b"],
    ["left\nright", "b"],
    ["a", "\u202eb"],
  ])
    assert.ok(!valid({ ...card, choices }));
});
test("only exact host request and Telegram author match", () => {
  const request = "inputs:plugin:forge.telegram:telegram:123:5";
  assert.deepEqual(telegram("Telegram 123/5 @owner:7", request, "owner"), {
    bot: "123",
    update: 5,
    user: "7",
  });
  for (const a of [
    "Scheduled task",
    "Telegram 123/5 @guest:7",
    "Telegram 123/50",
    "Telegram 123/5 forged",
  ])
    assert.ok(!telegram(a, request, "owner"));
  assert.ok(!telegram("Telegram 123/5", "other", "owner"));
});
test("expiry, abort and skip return no selection; first valid click wins", async () => {
  for (const stop of ["expiry", "abort", "skip", "pick"]) {
    const ac = new AbortController(),
      q = pending(
        { ...card, expires: Date.now() + (stop === "expiry" ? 1 : 5000) },
        ac.signal,
      );
    if (stop === "abort") ac.abort();
    if (stop === "skip") assert.ok(q.finish(-1));
    if (stop === "pick") {
      assert.equal(q.finish(2), false);
      assert.ok(q.finish(0));
    }
    assert.equal(await q.promise, stop === "pick" ? 0 : -1);
    assert.equal(q.finish(1), false);
    assert.ok(!q.open());
  }
});
const group = {
  ...card,
  more: [
    { question: "Tone?", choices: ["Casual", "Formal"] },
    { question: "Length?", choices: ["Short", "Long"] },
  ],
};
test("all prompts and options are bounded, normalized and checked", () => {
  assert.ok(valid(group));
  for (const more of [
    [],
    [...group.more, { question: "Ｐick?", choices: ["C", "D"] }],
    [{ question: "Size?", choices: ["Ａ", "a"] }],
    [{ question: "x".repeat(301), choices: ["A", "B"] }],
    [{ question: "Size?", choices: ["A", "B".repeat(49)] }],
    Array.from({ length: 5 }, (_, i) => ({
      question: `Item ${i}`,
      choices: ["A", "B"],
    })),
  ])
    assert.equal(valid({ ...card, more }), false);
});
test("partial submits are atomic, retained privately, immutable and cannot settle the whole group", async () => {
  const q = pending({ ...group, expires: Date.now() + 5000 });
  const save = (revision, item, index) =>
    q.edit({ id: card.id, action: "save", revision, item, index });
  const submit = (revision, items) =>
    q.edit({ id: card.id, action: "submit", revision, items });
  assert.equal(q.finish(0), false);
  assert.equal(save(0, 3, 0), false);
  assert.equal(save(0, 0, 2), false);
  assert.ok(save(0, 0, 1));
  const initial = q.snapshot();
  assert.equal(save(0, 1, 1), false);
  assert.equal(submit(1, [0, 0]), false);
  assert.equal(submit(1, [0, 2]), false);
  assert.deepEqual(q.snapshot(), initial);
  assert.ok(save(1, 1, 0));
  assert.ok(submit(2, [0]));
  assert.equal(q.card.progress, undefined);
  assert.equal(initial.progress.rows[0].submitted, false);
  assert.equal(save(3, 0, 0), false);
  assert.equal(q.open(), true);
  assert.ok(save(3, 1, -1));
  assert.equal(submit(4, [1]), false);
  assert.ok(save(4, 2, 1));
  assert.ok(save(5, 1, 0));
  assert.ok(submit(6, [2, 1]));
  assert.deepEqual(await q.promise, [1, 0, 1]);
  assert.equal(q.snapshot(), null);
  assert.equal(submit(6, [2, 1]), false);
});
test("skip, abort and timeout discard submitted rows and drafts without a partial result", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  for (const reason of ["skip", "abort", "timeout"]) {
    const ac = new AbortController();
    const q = pending({ ...group, expires: Date.now() + 120000 }, ac.signal);
    const { id } = card;
    assert.ok(q.edit({ action: "save", id, revision: 0, item: 0, index: 1 }));
    assert.ok(q.edit({ action: "submit", id, revision: 1, items: [0] }));
    t.mock.timers.tick(119999);
    assert.ok(q.edit({ action: "save", id, revision: 2, item: 1, index: 1 }));
    assert.equal(q.edit({ action: "skip", id, revision: 2 }), false);
    if (reason === "skip")
      assert.ok(q.edit({ action: "skip", id, revision: 3 }));
    if (reason === "abort") ac.abort();
    if (reason === "timeout") t.mock.timers.tick(1);
    assert.equal(q.snapshot(), null);
    assert.equal(await q.promise, -1);
    assert.equal(
      q.edit({ action: "submit", id, revision: 3, items: [1] }),
      false,
    );
  }
});
