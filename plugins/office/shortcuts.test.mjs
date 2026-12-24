import test from "node:test";
import assert from "node:assert/strict";
import { cellAt, slideAt, paragraphAt } from "./shortcuts.ts";
test("cell hints only use bounded addresses with matching rows and no preview value", () => {
  const row = "[/Dados 1/row[3]] A3=hint\tB3=other";
  assert.deepEqual(cellAt(row, "B3=other"), { first: "Dados 1", second: "B3" });
  for (const text of ["XFE3=", "A4=", "A0=", "/Other/A3=", "A3"])
    assert.equal(cellAt(row, text), undefined);
  for (const bad of [
    "[/../row[3]] A3=",
    "[/A/B/row[3]] A3=",
    "[/Demo/row[0]] A3=",
    "A3=",
  ])
    assert.equal(cellAt(bad, "A3="), undefined);
  assert.equal(
    cellAt("[/Sheet/row[1048577]] A1048577=", "A1048577="),
    undefined,
  );
});
test("only positional paragraphs and exact slide headers can suggest first run or shape", () => {
  assert.deepEqual(paragraphAt("[/body/p[12]] Example"), {
    first: "12",
    second: "1",
  });
  assert.deepEqual(slideAt("=== /slide[2] ==="), { first: "2", second: "1" });
  for (const line of [
    "[/body/p[@paraId=00100000]] Example",
    "[/body/p[0]] Example",
    "[/body/p[2]/r[4]] Example",
    "=== /slide[0] ===",
    "=== /slide[12] === more",
  ]) {
    assert.equal(paragraphAt(line), undefined);
    assert.equal(slideAt(line), undefined);
  }
});
