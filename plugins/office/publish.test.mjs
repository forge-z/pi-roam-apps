import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DeskState, publish } from "./desk.ts";

test("a failed partial write leaves no hidden staging file or published document", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "office-copy-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = new DeskState();
  // FileHandle.writeFile also accepts an iterable: inject failure after the first chunk.
  async function* faulty() {
    yield Buffer.from("partial");
    throw Error("simulated write failure");
  }
  await assert.rejects(
    publish(dir, "xlsx", faulty(), state, state.revision, assert.fail),
    /simulated write failure/,
  );
  assert.deepEqual(await readdir(dir), []);
  assert.equal(state.active, "");
});
