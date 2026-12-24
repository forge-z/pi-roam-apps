import assert from "node:assert/strict";
import test from "node:test";
import { search, contextPayload } from "./ranking.ts";
import { recall } from "./core.ts";
const note = (key, text, date = "2024-01-01") => ({
  key,
  text,
  date,
  source: "manual",
  revision: "1",
});
test("BM25 rewards rare terms, repetition and concise matches", () => {
  const first = (texts, q) =>
    search(
      texts.map((text, i) => note("n" + i, text)),
      q,
    )[0].key;
  assert.equal(first(["alpha", "beta", "alpha"], "alpha beta"), "n1");
  assert.equal(first(["alpha bravo", "alpha alpha"], "alpha"), "n1");
  assert.equal(first(["alpha bravo charlie", "alpha"], "alpha"), "n1");
});
test("one typo, not fuzzy identifiers, short words or multiple edits", () => {
  const data = JSON.stringify([
    note("a", "arquitetura"),
    note("b", "code1234"),
    note("c", "abcd"),
    note("memory.project", "arquitetura"),
  ]);
  for (const q of [
    "arquietura",
    "arquiteturra",
    "arquitetrra",
    "arquitetrua",
  ]) {
    assert.equal(recall(data, q).total, 0);
    assert.deepEqual(
      recall(data, q, 0, true).notes.map((n) => n.key),
      ["a"],
    );
  }
  for (const q of ["arxxitetura", "code1235", "abdc"])
    assert.equal(recall(data, q, 0, true).total, 0);
});
test("only matching notes get a bounded recency bonus; invalid and future dates ignored", () => {
  const notes = [
    note("a", "alpha"),
    note("b", "alpha", "2025-01-01"),
    note("c", "alpha", "2030-01-01"),
    note("d", "alpha", "bad"),
    note("e", "beta", "2025-01-01"),
  ];
  assert.deepEqual(
    search(notes, "alpha", undefined, Date.parse("2025-01-01")).map(
      (n) => n.key,
    ),
    ["b", "a", "c", "d"],
  );
});
test("bilingual related results follow exact results, with stable pagination", () => {
  const data = JSON.stringify([
    note("c", "monitoramento"),
    ...Array.from({ length: 10 }, (_, i) => note(String(i), "metrics")),
  ]);
  assert.equal(recall(data, "metrics", 10, true).notes[0].key, "c");
});
test("context budget accounts for escaping and never truncates JSON", () => {
  const hit = { key: "a", scope: "session", text: "<".repeat(100) };
  const payload = contextPayload([hit, hit]);
  assert.ok(payload.length <= 1200);
  assert.ok(!payload.includes("<"));
  assert.deepEqual(JSON.parse(payload), [hit]);
  assert.equal(contextPayload([]), undefined);
  assert.equal(
    JSON.parse(contextPayload(Array(9).fill({ ...hit, text: "ok" }))).length,
    4,
  );
});
test("an oversized escaped result does not hide the next eligible hit", () => {
  const short = { key: "next", scope: "session", text: "brief" };
  const payload = contextPayload([
    { ...short, key: "large", text: "<".repeat(220) },
    short,
  ]);
  assert.deepEqual(JSON.parse(payload), [short]);
});
