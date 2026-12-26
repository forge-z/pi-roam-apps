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
  let gap = false;
  if (after ? page.at(-1)?.id !== after : page.length > limit) gap = true;
  for (let i = Math.min(limit, page.length) - 1; i >= 0; i--) {
    const entry = page[i]!;
    if (entry.id <= after) continue;
    if (ResetEntry.is(entry)) {
      events.length = 0;
      gap = true;
      continue;
    }
    if (!ToolResultEntry.is(entry)) continue;
    const m = entry.model?.[0];
    if (m?.role !== "toolResult") {
      skipped++;
      gap = true;
      events.length = 0;
      continue;
    }
    const name = sources.find((s) => s === m.toolName);
    if (!name) {
      skipped++;
      continue;
    }
    if (
      !Number.isSafeInteger(m.timestamp) ||
      m.timestamp <= 0 ||
      m.timestamp > now ||
      typeof m.isError !== "boolean"
    ) {
      skipped++;
      gap = true;
      events.length = 0;
      continue;
    }
    events.push({ source: name, at: m.timestamp, failed: m.isError });
  }
  return { head, now, events, skipped, gap };
}
