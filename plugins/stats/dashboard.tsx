import { useState } from "react";
import type { Period, Snapshot } from "./contract.ts";
import s from "./web.module.css";

const periods: Record<Period, string> = {
  hour: "Last hour",
  day: "24 hours",
  week: "7 days",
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
function Groups({ rows, title }: { rows: Snapshot["tools"]; title: string }) {
  if (!rows.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      {rows.map(({ name, count, errors, time }) => (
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
        </div>
      ))}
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
function Report({ data: d }: { data: Snapshot }) {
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
      <p role="status">
        {new Date(d.at).toLocaleString()} · {d.scanned} entries scanned
        {d.more ? " · Partial: older entries not scanned." : ""}
        {d.excluded
          ? ` · ${d.excluded} invalid or future timestamps skipped.`
          : ""}
      </p>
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
export function Dashboard({
  read,
}: {
  read: (period: Period) => Promise<Snapshot>;
}) {
  const [period, setPeriod] = useState<Period>("day"),
    [data, setData] = useState<Snapshot>(),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  async function load(next: Period) {
    setPeriod(next);
    setBusy(true);
    setData(undefined);
    setFailed(false);
    try {
      setData(await read(next));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.box}>
      <header className={s.line}>
        <h2>Main conversation</h2>
        <button disabled={busy} onClick={() => void load(period)}>
          {busy ? "Reading…" : data ? "Refresh" : "Read stats"}
        </button>
      </header>
      <p>
        Latest 250 entries only. No subagents or separate jobs. Snapshots stay
        in this pane.
      </p>
      <div
        className={s.periods}
        role="group"
        aria-label="Read a snapshot by period"
      >
        {(Object.keys(periods) as Period[]).map((p) => (
          <button
            key={p}
            disabled={busy}
            aria-pressed={period === p}
            onClick={() => void load(p)}
          >
            {periods[p]}
          </button>
        ))}
      </div>
      {failed ? (
        <p role="alert">
          Stats unavailable. Check that this session is owner-only and its
          worker is available, then retry.
        </p>
      ) : data ? (
        <Report data={data} />
      ) : (
        <p role="status">
          {busy
            ? "Reading session metadata…"
            : "Choose a period or read stats to start. No background collection."}
        </p>
      )}
    </div>
  );
}
