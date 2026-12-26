import { useEffect, useRef, useState } from "react";
import { sources, type Batch } from "./contract.ts";
import { empty, historyLimit, status, update, type Monitor } from "./core.ts";
import css from "./web.module.css";

const time = (ms: number) =>
  new Date(ms).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "medium",
  });
const labels = {
  unknown: "Unknown",
  success: "Success observed",
  error: "One error",
  incident: "Repeated errors",
  recovered: "Success after errors",
};

export function Panel({
  sample,
}: {
  sample: (begin: boolean) => Promise<Batch>;
}) {
  const [data, setData] = useState<Monitor>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [received, setReceived] = useState(0);
  const [clock, tick] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const rpc = useRef(sample);
  rpc.current = sample;
  async function refresh(begin: boolean) {
    if (pending.current) return;
    const request = generation.current;
    pending.current = true;
    wait(true);
    fail(false);
    try {
      const batch = await rpc.current(begin);
      if (request !== generation.current) return;
      const receipt = Date.now();
      setReceived(receipt);
      tick(receipt);
      setData((old) => update(begin || !old ? empty() : old, batch));
    } catch {
      if (request === generation.current) {
        setData(undefined);
        fail(true);
      }
    } finally {
      if (request === generation.current) {
        pending.current = false;
        wait(false);
      }
    }
  }
  const active = !!data;
  useEffect(() => {
    if (!active) return;
    const poll = () => {
      tick(Date.now());
      if (!document.hidden) void refresh(false);
    };
    const timer = setInterval(poll, 30000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [active]);
  function stop() {
    generation.current++;
    pending.current = false;
    wait(false);
    setData(undefined);
  }
  const age = clock - received;
  const delayed = age > 60000 || age < 0;
  return (
    <section className={css.panel} aria-label="Health">
      <h2>Tool results</h2>
      <p>
        Two consecutive errors from the same tool within 15 minutes count as an
        incident. A later success records recovery. Neither proves a service
        outage or availability.
      </p>
      {!data ? (
        <>
          <p>
            Watch new results in this private session’s main conversation.
            Health keeps only metadata in memory while this panel is open. No
            probes, notifications or retries.
          </p>
          <p>
            Top-level tools only: {sources.join(", ")}. Calls inside code mode
            are not measured separately.
          </p>
          <button disabled={busy} onClick={() => void refresh(true)}>
            {busy ? "Starting…" : "Start observing"}
          </button>
          {error && (
            <p role="alert">
              Observation stopped. Check the connection and make sure the
              session is owner-only before starting again.
            </p>
          )}
        </>
      ) : (
        <>
          <div className={css.controls}>
            <button disabled={busy} onClick={() => void refresh(false)}>
              {busy ? "Checking…" : "Refresh"}
            </button>
            <button onClick={stop}>Stop &amp; clear</button>
          </div>
          <p role="status">
            {delayed
              ? "Update delayed. Current status unknown."
              : `Last checked ${time(data.now)}`}
            <br />
            {data.observed} results · {data.skipped} skipped · {data.gaps} gaps
          </p>
          {data.gaps > 0 && (
            <p>
              Coverage incomplete. Streaks reset at missing or inconsistent
              evidence.
            </p>
          )}
          {sources.map((source) => {
            const signal = data.signals[source];
            const state = delayed ? "unknown" : status(signal, data.now + age);
            return (
              <article key={source}>
                <div className={css.row}>
                  <strong>{source}</strong>
                  <span>{labels[state]}</span>
                </div>
                <small>
                  {signal
                    ? `Last result ${time(signal.at)}`
                    : "No result observed"}
                </small>
              </article>
            );
          })}
          <p>
            <small>
              Checks every 30 seconds while visible. Results older than 15
              minutes are unknown. Only top-level results count.
            </small>
          </p>
          <h3>Recent transitions</h3>
          {!data.history.length && <p>No incidents observed.</p>}
          {data.history.map(({ source, state, at }, i) => (
            <article key={i}>
              <div className={css.row}>
                <strong>{source}</strong>
                <span>{state === "incident" ? "Incident" : "Recovery"}</span>
              </div>
              <small>{time(at)}</small>
            </article>
          ))}
          <p>
            <small>
              Last {historyLimit} transitions in this panel only. Closing it
              clears the history.
            </small>
          </p>
        </>
      )}
    </section>
  );
}
