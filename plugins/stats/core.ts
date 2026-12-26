import { AssistantEntry, ToolResultEntry } from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import type { Period, Snapshot } from "./contract.ts";

function timing(values: number[]) {
  const samples = values.length;
  if (!samples) return { samples };
  values.sort((a, b) => a - b);
  return {
    samples,
    median:
      values[Math.floor((samples - 1) / 2)]! / 2 +
      values[Math.floor(samples / 2)]! / 2,
    p90: values[Math.ceil(samples * 0.9) - 1]!,
  };
}
function groups() {
  const rows = new Map<
    string,
    { name: string; count: number; errors: number; times: number[] }
  >();
  return {
    add(name: string, error: boolean, duration: number | undefined) {
      const row = rows.get(name) ?? {
        name,
        count: 0,
        errors: 0,
        times: [] as number[],
      };
      row.count++;
      if (error) row.errors++;
      if (valid(duration)) row.times.push(duration);
      rows.set(name, row);
    },
    list() {
      return Array.from(rows.values(), ({ name, count, errors, times }) => ({
        name,
        count,
        errors,
        time: timing(times),
      })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    },
  };
}
function valid(n: unknown): n is number {
  return (
    typeof n === "number" &&
    Number.isFinite(n) &&
    n >= 0 &&
    n <= Number.MAX_SAFE_INTEGER
  );
}
function label(name: string) {
  return typeof name === "string" && /^[a-zA-Z0-9_.:@+/-]{1,120}$/.test(name)
    ? name
    : "(other)";
}
const amount = () => ({ count: 0, value: 0 });
function add(
  sum: ReturnType<typeof amount>,
  n: number | undefined,
  money = false,
) {
  if (
    !valid(n) ||
    (!money && !Number.isSafeInteger(n)) ||
    !valid(sum.value + n)
  )
    return;
  sum.count++;
  sum.value += n;
}

// Only canonical result entries: replayed context and compaction summaries are not requests.
export function summarize(
  entries: readonly EntryRecord[],
  more: boolean,
  period: Period,
  at: number,
): Snapshot {
  const since =
    period === "sample"
      ? 0
      : at - { hour: 1, day: 24, week: 168 }[period] * 3600000;
  const models = groups(),
    tools = groups(),
    times: number[] = [];
  const sums = {
    total: amount(),
    input: amount(),
    output: amount(),
    read: amount(),
    write: amount(),
    reasoning: amount(),
    image: amount(),
    longWrite: amount(),
    provider: amount(),
    estimated: amount(),
  };
  let requests = 0,
    errors = 0,
    aborted = 0,
    limited = 0,
    deferred = 0,
    results = 0,
    toolErrors = 0,
    pluginInputs = 0,
    excluded = 0;
  for (const entry of entries) {
    const m = entry.model?.[0];
    if (!m) continue;
    const plugin = m.role === "user" && inputAuthor(entry)?.kind === "plugin";
    if (!plugin && !AssistantEntry.is(entry) && !ToolResultEntry.is(entry))
      continue;
    if (!valid(m.timestamp) || m.timestamp === 0 || m.timestamp > at) {
      excluded++;
      continue;
    }
    if (m.timestamp < since) continue;
    if (plugin) {
      pluginInputs++;
      continue;
    }
    if (m.role === "toolResult" && ToolResultEntry.is(entry)) {
      results++;
      if (m.isError) toolErrors++;
      tools.add(label(m.toolName), m.isError, m.durationMs);
    } else if (m.role === "assistant" && AssistantEntry.is(entry)) {
      requests++;
      if (m.stopReason === "error") errors++;
      if (m.stopReason === "aborted") aborted++;
      if (m.stopReason === "length") limited++;
      if (m.stopReason === "deferred") deferred++;
      models.add(
        `${label(m.provider)} / ${label(m.model)}`,
        m.stopReason === "error",
        m.durationMs,
      );
      if (valid(m.durationMs)) times.push(m.durationMs);
      const u = m.usage;
      if (!u) continue;
      add(sums.total, u.totalTokens);
      add(sums.input, u.input);
      add(sums.output, u.output);
      add(sums.read, u.cacheRead);
      add(sums.write, u.cacheWrite);
      add(sums.longWrite, u.cacheWrite1h);
      add(sums.reasoning, u.reasoning);
      add(sums.image, u.imageOutput);
      if (u.cost?.totalFromProvider === true)
        add(sums.provider, u.cost.total, true);
      else if (u.cost?.total > 0) add(sums.estimated, u.cost.total, true);
    }
  }
  return {
    period,
    at,
    scanned: entries.length,
    more,
    excluded,
    requests,
    errors,
    aborted,
    limited,
    deferred,
    results,
    toolErrors,
    pluginInputs,
    time: timing(times),
    models: models.list(),
    tools: tools.list(),
    ...sums,
  };
}
