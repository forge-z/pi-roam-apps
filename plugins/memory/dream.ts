import { matches, stale } from "./curate.ts";
import { manualKey, stored } from "./core.ts";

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
  const notes = stored(data);
  const report: Report = {
    at: now,
    notes: notes.filter((n) => manualKey(n.key)).length,
    duplicates: 0,
    conflicts: 0,
    similar: 0,
    aged: stale(notes, now).length,
  };
  for (const { reason } of matches(notes, true)) {
    if (reason === "duplicate") report.duplicates++;
    else if (reason === "possible conflict") report.conflicts++;
    else report.similar++;
  }
  return report;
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
