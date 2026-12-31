export type Window = {
  label: string;
  used: number;
  reset?: number;
  minutes?: number;
};
export function isPercent(n: unknown): n is number {
  return typeof n === "number" && n >= 0 && n <= 100;
}
export function isWindowMinutes(n: unknown): n is number {
  return (
    typeof n === "number" &&
    Number.isSafeInteger(n) &&
    n > 0 &&
    n <= 366 * 1440
  );
}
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
  const src = obj(input);
  const codex = provider === "ChatGPT";
  const rate = obj(codex ? src.rateLimits : src.rate_limits);
  if (codex && rate.limitId != null && rate.limitId !== "codex") return [];
  const buckets: Record<string, string> = codex
    ? { primary: "Primary", secondary: "Secondary" }
    : { five_hour: "5h", seven_day: "Weekly" };
  const rows: Window[] = [];
  for (const [key, fallback] of Object.entries(buckets)) {
    const w = obj(rate[key]);
    const [minutes, used, seconds] = codex
      ? [w.windowDurationMins, w.usedPercent, w.resetsAt]
      : [key === "five_hour" ? 300 : 10080, w.used_percentage, w.resets_at];
    const label =
      minutes === 300 ? "5h" : minutes === 10080 ? "Weekly" : fallback;
    if (!isPercent(used)) continue;
    if (seconds == null) {
      rows.push({ label, used });
      continue;
    }
    if (typeof seconds !== "number" || !Number.isSafeInteger(seconds)) continue;
    const reset = seconds * 1000;
    if (reset > now && reset < now + 366 * 86400000) {
      const row: Window = { label, used, reset };
      // Never infer Codex duration from primary/secondary or the time left.
      if (isWindowMinutes(minutes)) row.minutes = minutes;
      rows.push(row);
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
