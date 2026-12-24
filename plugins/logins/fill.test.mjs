import assert from "node:assert/strict";
import test from "node:test";
import { fillCurrent } from "./fill.ts";

test("manual fill rechecks the revision and origin after the Vault read", async () => {
  const sample = new Uint8Array([1]);
  for (const after of ["", "replacement", "unchanged"]) {
    let current = "unchanged";
    let applied = false;
    const result = await fillCurrent(
      async () => current,
      async (token, deliver) => {
        assert.equal(token, current);
        current = after;
        return deliver(sample);
      },
      async (bytes) => {
        assert.equal(bytes, sample);
        applied = true;
        return true;
      },
    );
    assert.equal(applied, after === "unchanged");
    assert.equal(result, applied);
  }
});

test("stale manual choices never start a Vault read", async () => {
  assert.equal(
    await fillCurrent(async () => "", assert.fail, assert.fail),
    false,
  );
});
