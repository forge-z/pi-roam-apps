import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import { readResources } from "./resources.ts";

const core = (user, idle) => ({
  model: "private",
  times: { user, idle, nice: 0, irq: 0, sys: 0 },
});

function fixture(t, cpus, free, disk) {
  const cpu = t.mock.method(os, "cpus", cpus);
  t.mock.method(os, "totalmem", () => 1000);
  t.mock.method(os, "freemem", () => free);
  t.mock.method(fs, "statfs", disk);
  return cpu.mock;
}

test("one bounded CPU delta, zero and full use, no host metadata", async (t) => {
  const samples = [
    [core(100, 500), core(100, 500)],
    [core(110, 590), core(140, 560)],
  ];
  const calls = fixture(
    t,
    () => samples.shift(),
    1000,
    async () => ({
      blocks: 100,
      bfree: 0,
      type: "private",
    }),
  );
  const { at, ...reading } = await readResources();
  assert.ok(Number.isSafeInteger(at));
  assert.deepEqual(reading, { cpu: 25, ram: 0, disk: 100 });
  assert.equal(calls.callCount(), 2);
});

test("invalid and failed counters are omitted independently without raw errors", async (t) => {
  const samples = [[core(70, 10)], [core(60, 30)]];
  fixture(
    t,
    () => samples.shift(),
    125,
    async () => {
      throw Error("private");
    },
  );
  const { at, ...reading } = await readResources();
  assert.deepEqual(reading, { ram: 88 });
});

test("missing CPU support and impossible totals are not shown as zero; cancellation skips sampling", async (t) => {
  const calls = fixture(
    t,
    () => [],
    -100,
    async () => ({ blocks: 0, bfree: 2 }),
  );
  await assert.rejects(readResources(AbortSignal.abort()));
  assert.equal(calls.callCount(), 0);
  assert.deepEqual(Object.keys(await readResources()), ["at"]);
});
