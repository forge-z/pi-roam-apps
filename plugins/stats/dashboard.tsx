import { useEffect, useRef, useState } from "react";
import { limits, type Limit, type Period, type Snapshot } from "./contract.ts";
import s from "./web.module.css";

const periods: Record<Period, string> = {
  hour: "Last hour",
  day: "24 hours",
  week: "7 days",
  "30d": "30 days",
  "90d": "90 days",
  sample: "All sampled",
};
const count = (n: number) => n.toLocaleString("en-US");
const ms = (n?: number) =>
  n === undefined
    ? "—"
    : `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ms`;
const money = (n: number) =>
  n > 0 && n < 0.000001
    ? "< $0.000001"
    : n.toLocaleString("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 6,
      });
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
                <Amount name="Reported tokens" data={row.total} total={count} />
                <Amount
                  name="Provider USD"
                  data={row.provider}
                  total={count}
                  cost
                />
                <Amount
                  name="Estimated USD"
                  data={row.estimated}
                  total={count}
                  cost
                />
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
function Amount({
  name,
  data,
  total,
  cost = false,
}: {
  name: string;
  data: Snapshot["input"];
  total: number;
  cost?: boolean;
}) {
  return (
    <div className={s.line}>
      <span>{name}</span>
      <span>
        <strong>
          {!data.count ? "—" : cost ? money(data.value) : count(data.value)}
        </strong>{" "}
        <small>
          ({data.count}/{total})
        </small>
      </span>
    </div>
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
            {tokens.map(([name, data]) => (
              <Amount key={name} name={name} data={data} total={d.requests} />
            ))}
          </section>
          <section>
            <h3>Model costs · USD</h3>
            <Amount
              name="Provider-reported"
              data={d.provider}
              total={d.requests}
              cost
            />
            <Amount
              name="Catalog estimate"
              data={d.estimated}
              total={d.requests}
              cost
            />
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
  const [selected, setPeriod] = useState<Period>(),
    [size, setLimit] = useState<Limit>(),
    [data, setData] = useState<Snapshot>(),
    [status, setStatus] = useState<Status>("idle");
  const pending = useRef<AbortController | undefined>(undefined);
  const period = selected ?? initial,
    limit = size ?? (Number(depth) as Limit);
  const busy = status === "busy";
  useEffect(() => () => pending.current?.abort(), []);

  function cancel() {
    pending.current?.abort();
    pending.current = undefined;
    setStatus("cancelled");
  }
  async function load(next: Period, depth: Limit) {
    if (pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setPeriod(next);
    setLimit(depth);
    setStatus("busy");
    setData(undefined);
    try {
      const result = await read(next, depth, request.signal);
      if (request.signal.aborted) return;
      setData(result);
      setStatus("idle");
    } catch {
      if (!request.signal.aborted) setStatus("failed");
    } finally {
      if (pending.current === request) pending.current = undefined;
    }
  }
  return (
    <div className={s.box}>
      <header className={s.line}>
        <h2>Main conversation</h2>
        {busy ? (
          <button onClick={cancel}>Cancel</button>
        ) : (
          <button onClick={() => void load(period, limit)}>
            {data ? "Refresh" : "Read stats"}
          </button>
        )}
      </header>
      <p>No subagents or separate jobs. Snapshots stay in this pane.</p>
      <div className={s.periods} role="group" aria-label="Read by period">
        {(Object.keys(periods) as Period[]).map((p) => (
          <button
            key={p}
            disabled={busy}
            aria-pressed={period === p}
            onClick={() => void load(p, limit)}
          >
            {periods[p]}
          </button>
        ))}
      </div>
      <div>
        <p>Entry limit · newest first</p>
        <div
          className={s.periods}
          role="group"
          aria-label="Read by entry limit"
        >
          {limits.map((depth) => (
            <button
              key={depth}
              disabled={busy}
              aria-pressed={limit === depth}
              onClick={() => void load(period, depth)}
            >
              {count(depth)}
            </button>
          ))}
        </div>
      </div>
      {status === "failed" ? (
        <p role="alert">
          Stats unavailable. Check that this session is owner-only and its
          worker is available, then retry.
        </p>
      ) : data ? (
        <Report data={data} limit={limit} />
      ) : (
        <p role="status">
          {busy
            ? `Scanning up to ${count(limit)} entries…`
            : status === "cancelled"
              ? "Scan cancelled."
              : "Choose a period or entry limit to read stats. No background collection."}
        </p>
      )}
    </div>
  );
}
