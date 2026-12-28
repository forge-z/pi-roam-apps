import { audit, stale } from "./curate.ts";
import { manualKey, parse } from "./core.ts";

// Each book keeps only the last report. No text, identifiers or old keys survive a deletion here.
export type Report = {
  at: number;
  notes: number;
  duplicates: number;
  conflicts: number;
  similar: number;
  aged: number;
};
export function summarize(data: string, now: number): Report {
  const notes = parse(data);
  const pairs = audit(notes, true);
  return {
    at: now,
    notes: notes.filter((n) => manualKey(n.key)).length,
    duplicates: pairs.filter((p) => p.reason === "duplicate").length,
    conflicts: pairs.filter((p) => p.reason === "possible conflict").length,
    similar: pairs.filter((p) => p.reason.startsWith("related")).length,
    aged: stale(notes, now).length,
  };
}
// Before today's cutoff there is no catch-up for yesterday. A restart after
// the cutoff catches up at most once, not once per missed night.
export function due(last: number, now: number) {
  const local =
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(
      "America/Sao_Paulo",
    );
  const cutoff = local.startOfDay().with({ hour: 3 }).epochMilliseconds;
  return now >= cutoff && last < cutoff;
}
