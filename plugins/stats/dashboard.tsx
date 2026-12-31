import { useEffect, useRef, useState } from "react";
import { limits, type Limit, type Period, type Snapshot } from "./contract.ts";
import s from "./web.module.css";

export const periods: Record<Period, string> = {
  hour: "Last hour",
  day: "24 hours",
  week: "7 days",
  "30d": "30 days",
  "90d": "90 days",
  sample: "All sampled",
};
const count = new Intl.NumberFormat("en-US").format;
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })
  .format;
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 6,
}).format;
const ms = (n?: number) => (n === undefined ? "—" : `${decimal(n)} ms`);
const money = (n: number) => (n > 0 && n < 0.000001 ? "< $0.000001" : usd(n));
type Group = Snapshot["models"][number] | Snapshot["tools"][number];
function Groups({ rows, title }: { rows: Group[]; title: string }) {
  if (!rows.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      {rows.map((row) => {
        const { name, count, errors, time } = row;
        return (
          <div className={s.group} key={name}>
            <div className={s.line}>
              <strong>{name}</strong>
              <span>
                {count} · {errors} errors
              </span>
            </div>
            <div className={s.track} aria-hidden="true">
              <div style={{ width: `${(100 * count) / rows[0]!.count}%` }} />
            </div>
            <small>
              Median {ms(time.median)} · p90 {ms(time.p90)} · {time.samples}/
              {count} timed
            </small>
            {"total" in row && (
              <>
                {amount("Reported tokens", row.total, count)}
                {row.cache.samples > 0 && (
                  <CacheSummary cache={row.cache} requests={count} compact />
                )}
                {amount("Provider USD", row.provider, count, money)}
                {amount("Estimated USD", row.estimated, count, money)}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
function amount(
  name: string,
  data: Snapshot["input"],
  total: number,
  format = count,
) {
  return (
    <div className={s.line} key={name}>
      <span>{name}</span>
      <span>
        <strong>{!data.count ? "—" : format(data.value)}</strong>{" "}
        <small>
          ({data.count}/{total})
        </small>
      </span>
    </div>
  );
}
function CacheSummary({
  cache: c,
  requests,
  compact = false,
}: {
  cache: Snapshot["cache"];
  requests: number;
  compact?: boolean;
}) {
  if (!c.samples)
    return <p>Unknown · no complete, nonempty prompt counters.</p>;
  return (
    <>
      <div className={s.line}>
        <span>Cache read share</span>
        <strong>{decimal((100 * c.read) / c.prompt)}%</strong>
      </div>
      <small>
        {count(c.read)} read / {count(c.prompt)} prompt tokens · {c.samples}/
        {requests} requests covered
      </small>
      {!compact && (
        <p>
          {count(c.prompt - c.read)} not read from cache, including{" "}
          {count(c.write)} written. New input is not necessarily waste.
        </p>
      )}
      {c.pairs ? (
        <>
          <div className={s.line}>
            <span>Possible repeat · est. tokens</span>
            <strong>{count(c.reprocessed)}</strong>
          </div>
          <small>
            {c.drops}/{c.pairs} comparable pairs lost cache coverage
          </small>
          {c.drops > 0 &&
            amount("Repeat share · est. USD", c.exposure, c.drops, money)}
          {!compact && c.drops > 0 && (
            <p>
              Assumes the cached prefix stayed the same between consecutive
              requests to the same model. Check for changes in instructions,
              tools or context after compaction. USD prorates catalog input and
              write costs (priced drops / drops). Do not add it to totals or
              treat it as proven waste.
            </p>
          )}
        </>
      ) : (
        !compact && (
          <p>
            Possible repeat unknown · no comparable pair with earlier reads or
            writes. Zero counters may be placeholders.
          </p>
        )
      )}
    </>
  );
}
function Report({ data: d, limit }: { data: Snapshot; limit: Limit }) {
  const tokens: [string, Snapshot["total"]][] = [
    ["Reported total", d.total],
    ["Input", d.input],
    ["Output", d.output],
    ["Cache read", d.read],
    ["Cache write", d.write],
    ["Reasoning · in output", d.reasoning],
    ["Images · in output", d.image],
    ["1h · in cache write", d.longWrite],
  ];
  return (
    <>
      <section role="status">
        <h3>{d.more ? "Partial scan" : "Main history scanned"}</h3>
        <p>
          {periods[d.period]} as of {new Date(d.at).toLocaleString()}
          <br />
          {count(d.scanned)} entries · {d.pages}{" "}
          {d.pages === 1 ? "page" : "pages"}
        </p>
        {d.more && (
          <p>
            Older entries may also match this period.{" "}
            {limit !== limits.at(-1)
              ? "Choose a higher entry limit to read further."
              : "Maximum scan size reached."}
          </p>
        )}
        {d.inherited && <p>History inherited from a fork is not counted.</p>}
        {d.excluded > 0 && (
          <p>{count(d.excluded)} invalid or future timestamps skipped.</p>
        )}
        {d.earliest !== undefined && d.latest !== undefined && (
          <small>
            Counted activity: {new Date(d.earliest).toLocaleString()}
            {d.latest !== d.earliest &&
              ` – ${new Date(d.latest).toLocaleString()}`}
          </small>
        )}
      </section>
      <div className={s.tiles}>
        {[
          ["Model requests", d.requests],
          ["Model errors", d.errors],
          ["Tool results", d.results],
          ["Tool errors", d.toolErrors],
        ].map(([name, value]) => (
          <div key={name}>
            <small>{name}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      {d.requests > 0 && (
        <>
          <section>
            <h3>Model latency</h3>
            <div className={s.line}>
              <span>
                Median <strong>{ms(d.time.median)}</strong>
              </span>
              <span>
                p90 <strong>{ms(d.time.p90)}</strong>
              </span>
            </div>
            <small>
              {d.time.samples}/{d.requests} timed · Full requests, including
              failures
            </small>
            <p>
              {d.aborted} aborted · {d.limited} length limits · {d.deferred}{" "}
              deferred
            </p>
          </section>
          <section>
            <h3>Tokens</h3>
            <small>
              Coverage: requests with a value / requests in period. Zero may be
              a placeholder. — means unavailable.
            </small>
            {tokens.map(([name, data]) => amount(name, data, d.requests))}
          </section>
          <section>
            <h3>Prompt cache</h3>
            <CacheSummary cache={d.cache} requests={d.requests} />
          </section>
          <section>
            <h3>Model costs · USD</h3>
            {amount("Provider-reported", d.provider, d.requests, money)}
            {amount("Catalog estimate", d.estimated, d.requests, money)}
            <small>
              Separate request sets. No invoice or quota data. Zero estimates
              are treated as unknown.
            </small>
          </section>
        </>
      )}
      {!d.requests && !d.results && (
        <p>No model or tool results in this sample for the selected period.</p>
      )}
      <Groups title="Models · requests" rows={d.models} />
      <Groups title="Tools · top-level results" rows={d.tools} />
      <section>
        <h3>Plugin inputs</h3>
        <p>{d.pluginInputs} recorded · Not a count of completed automations.</p>
      </section>
    </>
  );
}
type Status = "idle" | "busy" | "cancelled" | "failed";
export function Dashboard({
  read,
  initial,
  depth,
}: {
  initial: Period;
  depth: `${Limit}`;
  read: (
    period: Period,
    limit: Limit,
    signal: AbortSignal,
  ) => Promise<Snapshot>;
}) {
  const [selection, select] = useState<[Period, Limit]>(),
    [result, show] = useState<Status | Snapshot>("idle");
  const pending = useRef<AbortController | undefined>(undefined);
  const [period, limit] = selection ?? [initial, Number(depth) as Limit];
  const busy = result === "busy";
  const loaded = typeof result === "object";
  useEffect(() => () => pending.current?.abort(), []);

  function cancel() {
    pending.current?.abort();
    pending.current = undefined;
    show("cancelled");
  }
  async function load(next: Period, depth: Limit) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    select([next, depth]);
    show("busy");
    try {
      const data = await read(next, depth, request.signal);
      if (!request.signal.aborted) show(data);
    } catch {
      if (!request.signal.aborted) show("failed");
    } finally {
      if (pending.current === request) pending.current = undefined;
    }
  }
  function choice(value: Period | Limit) {
    const byPeriod = typeof value === "string";
    return (
      <button
        key={value}
        disabled={busy}
        aria-pressed={value === period || value === limit}
        onClick={() =>
          void (byPeriod ? load(value, limit) : load(period, value))
        }
      >
        {byPeriod ? periods[value] : count(value)}
      </button>
    );
  }
  return (
    <div className={s.box}>
      <header className={s.line}>
        <h2>Main conversation</h2>
        {busy ? (
          <button onClick={cancel}>Cancel</button>
        ) : (
          <button onClick={() => void load(period, limit)}>
            {loaded ? "Refresh" : "Read stats"}
          </button>
        )}
      </header>
      <p>No subagents or separate jobs. Snapshots stay in this pane.</p>
      <div className={s.periods} role="group" aria-label="Read by period">
        {(Object.keys(periods) as Period[]).map(choice)}
      </div>
      <div>
        <p>Entry limit · newest first</p>
        <div
          className={s.periods}
          role="group"
          aria-label="Read by entry limit"
        >
          {limits.map(choice)}
        </div>
      </div>
      {result === "failed" ? (
        <p role="alert">
          Stats unavailable. Check that this session is owner-only and its
          worker is available, then retry.
        </p>
      ) : loaded ? (
        <Report data={result} limit={limit} />
      ) : (
        <p role="status">
          {busy
            ? `Scanning up to ${count(limit)} entries…`
            : result === "cancelled"
              ? "Scan cancelled."
              : "Choose a period or entry limit to read stats. No background collection."}
        </p>
      )}
    </div>
  );
}
