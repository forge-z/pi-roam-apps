import type { Window } from "./official.ts";

// One reading, not a trend across polls. A cached snapshot must give the
// same estimate for its entire lifetime, even if the popup is reopened.
export function pace(
  { used, minutes, reset }: Window,
  at: number,
  now = Date.now(),
) {
  if (
    !Number.isFinite(used) ||
    used < 0 ||
    used > 100 ||
    !minutes ||
    !Number.isSafeInteger(minutes) ||
    minutes < 1 ||
    minutes > 366 * 1440 ||
    !reset ||
    !Number.isSafeInteger(reset) ||
    !Number.isSafeInteger(now) ||
    reset <= now ||
    !Number.isSafeInteger(at) ||
    at <= 0 ||
    at > now
  )
    return;
  const duration = minutes * 60000;
  const elapsed = duration - (reset - at);
  // Avoid projecting an entire window from a fraction of a refresh interval.
  if (elapsed < 60000 || elapsed >= duration) return;
  const projected = (used * duration) / elapsed;
  const limitAt =
    used > 0 && used < 100 && projected > 100
      ? Math.round(at + ((100 - used) / used) * elapsed)
      : undefined;
  return {
    elapsedPercent: (elapsed * 100) / duration,
    pointsPerHour: (used * 3600000) / elapsed,
    // Never project beyond the cap or claim an exact time for an already full window.
    atReset: Math.min(100, projected),
    limitAt: limitAt !== undefined && limitAt < reset ? limitAt : undefined,
  };
}
