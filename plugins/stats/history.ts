import { sleep, type Context } from "@earendil-works/pi-roam/v1";
import type { Conversation, Cursor } from "@earendil-works/pi-roam/v1/worker";
import type { Limit, Period, Snapshot } from "./contract.ts";
import { aggregate } from "./core.ts";

const pageSize = 125;

// One descending scan. Only the opaque cursor and bounded statistics (including
// at most one timing per entry per distribution) survive a page on the worker.
export async function scanHistory(
  main: Pick<Conversation, "id" | "entries">,
  period: Period,
  limit: Limit,
  ctx: Context,
  checkMain: () => void,
  at = Date.now(),
): Promise<Snapshot> {
  const report = aggregate(period, at);
  let cursor: Cursor | undefined;
  let previous = Infinity;
  let pages = 0;
  do {
    // Give the worker a chance to process cancellation even on cached reads.
    if (pages) await sleep(0, ctx);
    ctx.abortSignal?.throwIfAborted();
    checkMain();
    const page = await main.entries(
      { order: "descending" },
      pageSize,
      cursor,
      ctx,
    );
    ctx.abortSignal?.throwIfAborted();
    checkMain();
    pages++;
    if (
      page.items.length > pageSize ||
      (!page.items.length && page.next !== undefined)
    )
      throw Error("Invalid history page");
    for (const entry of page.items) {
      // Durable is fork-aware. Stop before inherited history, even on page one.
      if (entry.conversationId !== main.id)
        return report.finish(pages, false, true);
      if (!(entry.id < previous)) throw Error("History did not advance");
      previous = entry.id;
      report.record(entry);
    }
    // Entry order is not timestamp order; an old timestamp cannot end a window.
    cursor = page.next;
  } while (cursor !== undefined && pages * pageSize < limit);
  return report.finish(pages, cursor !== undefined);
}
