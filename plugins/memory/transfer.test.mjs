import test from "node:test";
import assert from "node:assert/strict";
import { importNotes, exportNotes } from "./transfer.ts";
const pack = (...notes) => JSON.stringify({ version: 1, notes });
const a = { key: "demo", text: "hello" };
test("export excludes controls, attribution, history and automatic entries", () => {
  const source = JSON.stringify([
    { ...a, source: "secret", history: [{ text: "old" }] },
    { ...a, key: "memory.auto" },
    { ...a, key: "auto.os" },
  ]);
  const json = exportNotes(source);
  assert.deepEqual(JSON.parse(json), JSON.parse(pack(a)));
  const out = importNotes("[]", json);
  assert.equal(out.status, "saved");
  assert.equal(JSON.parse(out.data)[0].source, "JSON import");
  assert.equal(importNotes(out.data, json).status, "conflict");
});
test("invalid batches return no partial state", () => {
  for (const bad of [
    a,
    null,
    { key: "memory.ai", text: "bad" },
    { key: "auto.style", text: "bad" },
    { key: "x", text: "password=bad" },
    { key: "b", text: "", source: "x" },
    { key: "long", text: "x".repeat(501) },
  ])
    assert.equal(importNotes("[]", pack(a, bad)).data, undefined);
  for (const json of ["null", "{", "[]", "x".repeat(100001)])
    assert.equal(importNotes("[]", json).data, undefined);
});
test("full 100-note round trip; no writes over capacity", () => {
  const json = pack(
    ...Array.from({ length: 100 }, (_, i) => ({
      key: `item.${i}`,
      text: "x".repeat(500),
    })),
  );
  const result = importNotes("[]", json);
  assert.equal(result.status, "saved");
  assert.equal(JSON.parse(exportNotes(result.data)).notes.length, 100);
  assert.equal(importNotes(result.data, pack(a)).status, "full");
});

test("maximum escaped JSON export round-trips in the original order", () => {
  const source = JSON.stringify(
    Array.from({ length: 100 }, (_, i) => ({
      key: `note.${i}`.padEnd(64, "a"),
      text: "\u0001".repeat(500),
    })),
  );
  const exported = exportNotes(source);
  assert.ok(exported.length > 300000);
  const restored = importNotes("[]", exported);
  assert.equal(restored.status, "saved");
  assert.equal(exportNotes(restored.data), exported);
  assert.equal(importNotes("[]", " ".repeat(320001)).status, "too large");
});
