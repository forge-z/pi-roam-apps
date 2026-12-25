import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DeskState, operation, panel, publish } from "./desk.ts";
import { excel, complex } from "./test/fixtures.mjs";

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

const file = "sample.xlsx";
async function desk(t) {
  const dir = await mkdtemp(join(tmpdir(), "office-tabs-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = new DeskState();
  state.select(file, excel());
  const path = join(dir, file);
  await writeFile(path, excel());
  return { dir, state, path };
}
test("a second tab cannot overtake a pending read; handback invalidates it", async (t) => {
  const { dir, state } = await desk(t);
  const { revision } = state.control(true, state.revision);
  const read = panel(
    state,
    dir,
    { action: "download", revision },
    async () => {},
  );
  assert.equal(
    (await panel(state, dir, { action: "open", revision }, assert.fail)).status,
    "Office busy",
  );
  state.control(false, revision);
  await assert.rejects(read, /Stale/);
  assert.equal(state.busy, false);
});
test("stale revision or cancellation during staging leaves no published file", async (t) => {
  const { dir, state } = await desk(t);
  const abort = new AbortController();
  for (const invalidate of [
    () => state.control(true, state.revision),
    () => abort.abort(),
  ]) {
    await assert.rejects(
      publish(
        dir,
        "xlsx",
        complex(),
        state,
        state.revision,
        async () => {
          invalidate();
        },
        abort.signal,
      ),
      /Stale|aborted/,
    );
    assert.deepEqual(await readdir(dir), [file]);
    assert.equal(state.active, file);
  }
});
test(
  "replacement during inspect, open, field, preview or final save check cannot escape",
  { skip: !process.env.OFFICE_TEST_BINARY },
  async (t) => {
    const { dir, state, path } = await desk(t);
    const replace = () => writeFile(path, complex());
    const inspect = { action: "inspect", format: "xlsx", file, view: "text" };
    await assert.rejects(
      operation(state, dir, inspect, false, replace),
      /Source changed/,
    );
    const { revision } = state.control(true, state.revision);
    for (const action of [
      "open",
      "field",
      "download",
      ...(process.env.OFFICE_VISUAL_TEST ? ["visual"] : []),
    ]) {
      await writeFile(path, excel());
      await assert.rejects(
        panel(state, dir, { action, revision, target: "/Inputs/A1" }, replace),
        /Source changed/,
      );
      assert.equal(state.revision, revision);
    }
    await writeFile(path, excel());
    let checks = 0;
    const request = {
      action: "edit",
      file,
      format: "xlsx",
      changes: [{ target: "/Inputs/A1", value: "12" }],
    };
    await assert.rejects(
      panel(state, dir, { action: "save", revision, request }, async () => {
        if (++checks === 2) await replace();
      }),
      /Source changed/,
    );
    assert.equal(checks, 2);
    assert.equal(state.revision, revision);
    assert.deepEqual(await readdir(dir), [file]);
  },
);
