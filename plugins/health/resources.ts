import fs from "node:fs/promises";
import os from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import type { Reading } from "./contract.ts";

function used(total: number, free: number) {
  if (
    !Number.isSafeInteger(total) ||
    !Number.isSafeInteger(free) ||
    total <= 0 ||
    free < 0 ||
    free > total
  )
    return undefined;
  return Math.round(((total - free) / total) * 100);
}

// A short delta across all CPUs, not cumulative utilization since boot.
async function cpuUsage(signal?: AbortSignal) {
  const before = os.cpus();
  if (!before.length) return undefined;
  await delay(250, undefined, { signal });
  const after = os.cpus();
  if (after.length !== before.length) return undefined;
  let total = 0,
    idle = 0;
  for (const [i, cpu] of after.entries()) {
    for (const field of ["user", "nice", "sys", "idle", "irq"] as const) {
      const delta = cpu.times[field] - before[i].times[field];
      if (!Number.isSafeInteger(delta) || delta < 0) return undefined;
      total += delta;
      if (field === "idle") idle += delta;
    }
  }
  return used(total, idle);
}

// Unsupported counters must neither hide the other readings nor leak OS errors.
async function measure(
  read: () => number | undefined | Promise<number | undefined>,
) {
  try {
    return await read();
  } catch {
    return undefined;
  }
}

export async function readResources(signal?: AbortSignal): Promise<Reading> {
  signal?.throwIfAborted();
  const [cpu, ram, disk] = await Promise.all([
    measure(() => cpuUsage(signal)),
    measure(() => used(os.totalmem(), os.freemem())),
    measure(async () => {
      const { blocks, bfree } = await fs.statfs("/");
      return used(blocks, bfree);
    }),
  ]);
  signal?.throwIfAborted();
  return {
    at: Date.now(),
    ...(cpu !== undefined && { cpu }),
    ...(ram !== undefined && { ram }),
    ...(disk !== undefined && { disk }),
  };
}
