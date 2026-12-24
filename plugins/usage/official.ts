export type Window = { label: string; used: number; reset?: number };
function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
// Project only known subscription counters. Never expose a provider payload.
export function windows(
  provider: "ChatGPT" | "Claude",
  input: unknown,
  now = Date.now(),
): Window[] {
  const src = obj(input),
    rows: Window[] = [];
  function add(label: string, used: unknown, seconds: unknown) {
    if (
      typeof used !== "number" ||
      !Number.isFinite(used) ||
      used < 0 ||
      used > 100
    )
      return;
    if (seconds == null) {
      rows.push({ label, used });
      return;
    }
    if (typeof seconds !== "number" || !Number.isSafeInteger(seconds)) return;
    const reset = seconds * 1000;
    if (reset > now && reset < now + 366 * 86400000)
      rows.push({ label, used, reset });
  }
  if (provider === "ChatGPT") {
    const rate = obj(src.rateLimits);
    if (rate.limitId != null && rate.limitId !== "codex") return [];
    for (const key of ["primary", "secondary"]) {
      const w = obj(rate[key]),
        m = w.windowDurationMins;
      add(
        m === 300
          ? "5h"
          : m === 10080
            ? "Weekly"
            : key === "primary"
              ? "Primary"
              : "Secondary",
        w.usedPercent,
        w.resetsAt,
      );
    }
  } else {
    for (const key of ["five_hour", "seven_day"]) {
      const w = obj(obj(src.rate_limits)[key]);
      add(
        key === "five_hour" ? "5h" : "Weekly",
        w.used_percentage,
        w.resets_at,
      );
    }
  }
  return rows;
}
export function status(
  name: "ChatGPT" | "Claude",
  rows: Window[],
  zone = "America/Sao_Paulo",
  now = Date.now(),
) {
  const lines = rows
    .filter((w) => !w.reset || w.reset > now)
    .map((w) => {
      const n = Math.floor(w.used / 10);
      const when = w.reset
        ? ` · resets ${new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: zone }).format(w.reset)}`
        : "";
      return `${w.label} ${"▰".repeat(n)}${"▱".repeat(10 - n)} ${w.used}%${when}`;
    });
  return lines.length ? [name, ...lines].join("\n") : "";
}
