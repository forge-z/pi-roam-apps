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
