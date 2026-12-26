import type { Batch, Observation } from "./contract.ts";

export const windowMs = 15 * 60_000;
export const historyLimit = 30;
type Source = Observation["source"];
type Signal = {
  at: number;
  state: "success" | "error" | "incident" | "recovered";
};
type Transition = {
  source: Source;
  at: number;
  state: "incident" | "recovered";
};
export type Monitor = {
  signals: Partial<Record<Source, Signal>>;
  history: Transition[];
  observed: number;
  skipped: number;
  gaps: number;
  now: number;
};
export function empty(): Monitor {
  return { signals: {}, history: [], observed: 0, skipped: 0, gaps: 0, now: 0 };
}
export function status(signal: Signal | undefined, now: number) {
  if (!signal || signal.at > now || now - signal.at > windowMs)
    return "unknown";
  return signal.state;
}
// Only distinct entries beyond the worker's cursor arrive here. The native
// entry order disambiguates multiple results in the same millisecond.
export function update(previous: Monitor, batch: Batch): Monitor {
  const next: Monitor = {
    ...previous,
    signals: { ...previous.signals },
    history: [...previous.history],
    now: batch.now,
  };
  if (batch.gap || batch.now < previous.now) {
    next.signals = {};
    next.gaps++;
  }
  next.skipped += batch.skipped;
  for (const { source, at, failed } of batch.events) {
    const last = next.signals[source];
    if (last && at < last.at) {
      next.gaps++;
      delete next.signals[source];
      next.skipped++;
      continue;
    }
    const prior = status(last, at);
    const state = failed
      ? prior === "error" || prior === "incident"
        ? "incident"
        : "error"
      : last?.state === "incident"
        ? "recovered"
        : "success";
    next.observed++;
    next.signals[source] = { at, state };
    if (
      (state === "incident" && prior !== "incident") ||
      state === "recovered"
    ) {
      next.history.unshift({ source, at, state });
      next.history.length = Math.min(next.history.length, historyLimit);
    }
  }
  return next;
}
