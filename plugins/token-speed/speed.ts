import type { TranscriptItem } from "@earendil-works/pi-roam/v1/web";

// Look back through tool results, but never across a gap in the visible history.
export function lastSpeed(
  items: readonly TranscriptItem[],
): number | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i];
    if (item.kind !== "entry") break;
    const message = item.entry.model?.findLast((m) => m.role === "assistant");
    if (message?.role !== "assistant") continue;
    const { durationMs, usage, stopReason } = message;
    if (
      !durationMs ||
      durationMs < 0 ||
      !Number.isFinite(durationMs) ||
      !usage?.output ||
      usage.output < 0 ||
      !Number.isFinite(usage.output) ||
      ["aborted", "error", "deferred"].includes(stopReason)
    )
      return;
    return (usage.output * 1000) / durationMs;
  }
}
