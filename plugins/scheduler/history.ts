import type { DatabaseSync } from "node:sqlite";
import type { Entry } from "./contract.ts";

// Map exact bridge states only; a bad/unknown status must not turn into UI text.
const states = new Map<string, Entry["status"]>([
  ["sent", "sent"],
  ["enviado", "sent"],
  ["failed", "failed"],
  ["falha", "failed"],
  ["skipped", "skipped"],
  ["claimed", "claimed"],
  ["answered", "answered"],
  ["silent", "silent"],
  ["session changed", "changed"],
  ["unconfirmed", "unconfirmed"],
  ["delivery uncertain", "uncertain"],
  ["watch skipped", "skipped"],
  ["watch paused", "paused"],
  ["watch expired", "expired"],
  ["no new delivery failures", "clear"],
]);

export function history(db: DatabaseSync, sql = db.createTagStore()) {
  // Keep history's four-column INSERT compatible with older versions. Only
  // metadata is new, with the same lifetime as its existing claim ticket.
  db.exec(`CREATE TABLE IF NOT EXISTS cron_dispatch(
    ticket INTEGER PRIMARY KEY, item INTEGER, at INTEGER, kind TEXT, dispatched INTEGER DEFAULT 0);
    CREATE TRIGGER IF NOT EXISTS cron_dispatch_remove AFTER DELETE ON history BEGIN
      DELETE FROM cron_dispatch WHERE ticket=OLD.rowid;
    END;`);

  function track(
    ticket: number,
    item: number,
    at: number,
    kind: Entry["kind"],
  ) {
    sql.run`INSERT OR REPLACE INTO cron_dispatch(ticket,item,at,kind)
      VALUES(${ticket},${item},${at},${kind})`;
  }

  function observe<T extends { ticket: number }>(claim: T, scope: string) {
    const { ticket } = claim;
    // The live bridge calls this only after launch/send succeeds. It cannot
    // finish a claim, trigger a watch, alter the dispatch or queue a retry.
    Object.defineProperty(claim, "dispatched", {
      value() {
        if (!db.isOpen) return;
        sql.run`UPDATE cron_dispatch SET dispatched=1 WHERE ticket=${ticket}
        AND EXISTS (SELECT 1 FROM history h WHERE h.rowid=cron_dispatch.ticket
          AND h.scope=${scope} AND h.id=cron_dispatch.item AND h.at=cron_dispatch.at
          AND h.status IN ('claimed','diagnostic claimed'))`;
      },
    });
    return claim;
  }

  function recent(scope: string): Entry[] {
    const rows = sql.all`SELECT h.at,h.status,d.kind,d.dispatched FROM history h
      LEFT JOIN cron_dispatch d ON h.rowid=d.ticket AND h.id=d.item AND h.at=d.at
      WHERE h.scope=${scope} ORDER BY h.rowid DESC LIMIT 50`;
    const events: Entry[] = [];
    for (const row of rows) {
      const { at, kind } = row;
      if (
        typeof at !== "number" ||
        !Number.isSafeInteger(at) ||
        at < 0 ||
        at > 8640000000000000
      )
        continue;
      const status =
        typeof row.status === "string"
          ? row.status.replace(/^diagnostic /, "")
          : "";
      events.push({
        at,
        kind:
          kind === "main" ||
          kind === "isolated" ||
          kind === "watch" ||
          kind === "diagnostic" ||
          kind === "reminder"
            ? kind
            : "legacy",
        dispatched: row.dispatched === 1,
        status: states.get(status) ?? "unknown",
      });
    }
    return events;
  }
  return { track, observe, recent };
}
