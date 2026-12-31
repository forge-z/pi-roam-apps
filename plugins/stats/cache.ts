import type { Snapshot } from "./contract.ts";

type Summary = Snapshot["cache"];
export const emptyCache = (): Summary => ({
  samples: 0,
  prompt: 0,
  read: 0,
  write: 0,
  pairs: 0,
  drops: 0,
  reprocessed: 0,
  exposure: { count: 0, value: 0 },
});

// One newer request survives the descending scan, never its prompt or entry.
export type Step = {
  name: string;
  at: number;
  read: number;
  nonRead: number;
  cost?: number;
};
type Usage = {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  cost?: { input: number; cacheWrite: number };
};
function priced(tokens: number, cost?: number) {
  if (!tokens) return 0;
  return typeof cost === "number" && cost > 0 && cost <= Number.MAX_SAFE_INTEGER
    ? cost
    : NaN;
}

export function recordCache(
  all: Summary,
  model: Summary,
  usage: Usage,
  name: string,
  at: number | undefined,
  later?: Step,
): Step | undefined {
  const { input, cacheRead: read, cacheWrite: write, cost } = usage;
  if (![input, read, write].every((n) => Number.isSafeInteger(n) && n >= 0))
    return;
  // Pi normalizes these three buckets as disjoint. No output, 1h subset or total.
  const prompt = input + read + write;
  if (!prompt || !Number.isSafeInteger(all.prompt + prompt)) return;
  for (const target of [all, model]) {
    target.samples++;
    target.prompt += prompt;
    target.read += read;
    target.write += write;
  }
  if (at === undefined || name.includes("(other)")) return;
  const cached = read + write;
  if (later && cached > 0 && later.name === name && later.at >= at) {
    // What if the previous cached prefix was still present? Only the later
    // request can incur a repeat, capped by its actual non-read tokens.
    const repeat = Math.min(later.nonRead, Math.max(0, cached - later.read));
    for (const target of [all, model]) {
      target.pairs++;
      if (!repeat) continue;
      target.drops++;
      target.reprocessed += repeat;
      if (later.cost !== undefined) {
        const estimate = later.cost * (repeat / later.nonRead);
        if (
          estimate > 0 &&
          target.exposure.value + estimate <= Number.MAX_SAFE_INTEGER
        ) {
          target.exposure.count++;
          target.exposure.value += estimate;
        }
      }
    }
  }
  // Catalog component costs only. Missing/zero pricing for any nonempty
  // component makes the blended estimate unavailable, even with a billed total.
  const usd = priced(input, cost?.input) + priced(write, cost?.cacheWrite);
  return {
    name,
    at,
    read,
    nonRead: input + write,
    cost: usd > 0 && usd <= Number.MAX_SAFE_INTEGER ? usd : undefined,
  };
}
