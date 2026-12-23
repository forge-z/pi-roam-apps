import { test } from "node:test";
import assert from "node:assert/strict";
import { due, summarize } from "./dream.ts";
const cutoff = Date.parse("2026-01-02T06:00:00Z");
test("03:00 São Paulo: catch up once, no backfill before the cutoff or after clock rollback", () => {
  const day = 86400000;
  assert.equal(due(cutoff - day, cutoff - 1), false);
  assert.equal(due(cutoff - day, cutoff), true);
  assert.equal(due(cutoff, cutoff + 3600000), false);
  assert.equal(due(cutoff + day, cutoff), false);
  assert.equal(due(cutoff, cutoff + 10 * day + 3600000), true);
});
test("counts only, no hidden notes, text, keys, history, captures or accidental changes", () => {
  const note = (key, text) => ({
    key,
    text,
    source: "sample",
    date: "2025-01-01",
    history: [{ text: "old" }],
  });
  const data = JSON.stringify([
    note("one", "Editor: A"),
    note("two", "Editor: A"),
    note("three", "Editor: B"),
    ...["auto.language", "episode.1", "procedure.example", "memory.review"].map(
      (k) => note(k, "Editor: A"),
    ),
  ]);
  assert.deepEqual(summarize(data, cutoff), {
    at: cutoff,
    notes: 3,
    duplicates: 1,
    conflicts: 2,
    similar: 0,
    aged: 3,
  });
});
