import test from "node:test";
import assert from "node:assert/strict";
import { recall, update } from "./core.ts";
const note = {
  key: "perfil.cafe",
  text: "Café sem açúcar",
  source: "pedido explícito",
  expected: "",
  revision: "a",
  date: "2026-12-21",
};
const { data } = update("[]", note);
test("accent-insensitive search across text and source", () => {
  assert.equal(recall(data, "cafe explicito").total, 1);
  assert.equal(recall("[]", "").total, 0);
});
test("reject stale writes", () =>
  assert.equal(update(data, { ...note, revision: "b" }).status, "conflict"));
test("replace without duplicates and forget", () => {
  const next = update(data, {
    ...note,
    text: "Chá",
    expected: "a",
    revision: "b",
  });
  assert.equal(recall(next.data, "").total, 1);
  assert.equal(
    update(next.data, { ...note, text: "", expected: "b", revision: "c" }).data,
    "[]",
  );
});
test("block common credential patterns", () =>
  assert.equal(
    update("[]", { ...note, text: "token=teste" }).status,
    "blocked",
  ));
test("no-op write keeps revision and pagination is newest first", () => {
  assert.equal(
    update(data, { ...note, expected: "a", revision: "b" }).status,
    "unchanged",
  );
  let state = data;
  for (let i = 1; i < 100; i++)
    state = update(state, {
      ...note,
      key: `fact.${i}`,
      revision: `r${i}`,
    }).data;
  assert.equal(recall(state, "").notes[0].key, "fact.99");
  assert.equal(recall(state, "", 99).notes[0].key, note.key);
  assert.equal(update(state, { ...note, key: "extra" }).status, "full");
});
