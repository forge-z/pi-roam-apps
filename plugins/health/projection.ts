import { ResetEntry, ToolResultEntry } from "@earendil-works/pi-roam/v1";
import { sources, type Observation } from "./contract.ts";

type Entry = NonNullable<Parameters<typeof ToolResultEntry.is>[0]>;
export const limit = 200;

// Durable returns newest first, including the cursor. A missing anchor or
// a reset breaks continuity: never infer an incident across that boundary.
export function project(page: readonly Entry[], after: number, now: number) {
  const head = Number(page[0]?.id ?? after);
  const events: Observation[] = [];
  let skipped = 0;
  let gap = after ? page.at(-1)?.id !== after : page.length > limit;
  for (let i = Math.min(limit, page.length) - 1; i >= 0; i--) {
    const entry = page[i]!;
    if (entry.id <= after) continue;
    const reset = ResetEntry.is(entry);
    if (!reset && !ToolResultEntry.is(entry)) continue;
    const m = reset ? undefined : entry.model?.[0];
    if (m?.role === "toolResult") {
      const source = sources.find((s) => s === m.toolName);
      if (!source) {
        skipped++;
        continue;
      }
      const invalidTime =
        !Number.isSafeInteger(m.timestamp) ||
        m.timestamp <= 0 ||
        m.timestamp > now;
      if (!invalidTime && typeof m.isError === "boolean") {
        events.push({ source, at: m.timestamp, failed: m.isError });
        continue;
      }
    }
    if (!reset) skipped++;
    // Resets and malformed results both break the streak.
    events.length = 0;
    gap = true;
  }
  return { head, now, events, skipped, gap };
}
