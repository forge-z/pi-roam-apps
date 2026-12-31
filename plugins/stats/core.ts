import { AssistantEntry, ToolResultEntry } from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import type { Period, Snapshot } from "./contract.ts";
import { emptyCache, recordCache, type Step } from "./cache.ts";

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
function groups<T extends object>(create: () => T) {
  const createRow = (name: string) => ({
    name,
    extra: create(),
    count: 0,
    errors: 0,
    times: new Array<number>(),
  });
  const rows = new Map<string, ReturnType<typeof createRow>>();
  return {
    add(name: string, error: boolean, duration: number | undefined) {
      // Bound both the maps and the number of labels sent to the pane.
      if (rows.size >= 64 && !rows.has(name)) name = "(additional labels)";
      const row = rows.getOrInsertComputed(name, createRow);
      row.count++;
      if (error) row.errors++;
      if (valid(duration)) row.times.push(duration);
      return row.extra;
    },
    list() {
      return Array.from(rows.values(), ({ times, extra, ...row }) => ({
        ...extra,
        ...row,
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

const modelAmounts = () => ({
  cache: emptyCache(),
  total: amount(),
  provider: amount(),
  estimated: amount(),
});

const hours = { hour: 1, day: 24, week: 168, "30d": 720, "90d": 2160 };

// Accumulate exact distributions across pages; never combine page percentiles.
export function aggregate(period: Period, at: number) {
  const since = period === "sample" ? 0 : at - hours[period] * 3600000;
  const models = groups(modelAmounts),
    tools = groups(() => ({})),
    times: number[] = [];
  const sums = {
    ...modelAmounts(),
    input: amount(),
    output: amount(),
    read: amount(),
    write: amount(),
    reasoning: amount(),
    image: amount(),
    longWrite: amount(),
  };
  const counts = {
    requests: 0,
    errors: 0,
    aborted: 0,
    limited: 0,
    deferred: 0,
    results: 0,
    toolErrors: 0,
    pluginInputs: 0,
  };
  let scanned = 0,
    excluded = 0;
  let earliest: number | undefined, latest: number | undefined;
  let newer: Step | undefined;

  // Replayed context and compaction summaries are not requests.
  function record(entry: EntryRecord) {
    scanned++;
    const m = entry.model?.[0];
    if (!m) return;
    const plugin = m.role === "user" && inputAuthor(entry)?.kind === "plugin";
    const assistant = m.role === "assistant" && AssistantEntry.is(entry);
    const tool = m.role === "toolResult" && ToolResultEntry.is(entry);
    if (!plugin && !assistant && !tool) return;
    // Never bridge a skipped or incomplete request, even across page boundaries.
    const later = newer;
    if (assistant) newer = undefined;
    if (!valid(m.timestamp) || m.timestamp === 0 || m.timestamp > at) {
      excluded++;
      return;
    }
    if (m.timestamp < since) return;
    earliest = Math.min(earliest ?? m.timestamp, m.timestamp);
    latest = Math.max(latest ?? m.timestamp, m.timestamp);
    if (plugin) {
      counts.pluginInputs++;
      return;
    }
    if (tool) {
      counts.results++;
      if (m.isError) counts.toolErrors++;
      tools.add(label(m.toolName), m.isError, m.durationMs);
    } else if (assistant) {
      counts.requests++;
      if (m.stopReason === "error") counts.errors++;
      if (m.stopReason === "aborted") counts.aborted++;
      if (m.stopReason === "length") counts.limited++;
      if (m.stopReason === "deferred") counts.deferred++;
      const name = `${label(m.provider)} / ${label(m.model)}`;
      const model = models.add(name, m.stopReason === "error", m.durationMs);
      if (valid(m.durationMs)) times.push(m.durationMs);
      const u = m.usage;
      if (!u) return;
      newer = recordCache(
        sums.cache,
        model.cache,
        u,
        name,
        ["stop", "toolUse", "length"].includes(m.stopReason)
          ? m.timestamp
          : undefined,
        later,
      );
      add(sums.input, u.input);
      add(sums.output, u.output);
      add(sums.read, u.cacheRead);
      add(sums.write, u.cacheWrite);
      add(sums.longWrite, u.cacheWrite1h);
      add(sums.reasoning, u.reasoning);
      add(sums.image, u.imageOutput);
      for (const target of [sums, model]) {
        add(target.total, u.totalTokens);
        if (u.cost?.totalFromProvider === true)
          add(target.provider, u.cost.total, true);
        else if (u.cost?.total > 0) add(target.estimated, u.cost.total, true);
      }
    }
  }

  function finish(pages: number, more: boolean, inherited = false): Snapshot {
    return {
      period,
      at,
      scanned,
      pages,
      inherited,
      earliest,
      latest,
      more,
      excluded,
      ...counts,
      time: timing(times),
      models: models.list(),
      tools: tools.list(),
      ...sums,
    };
  }
  return { record, finish };
}
