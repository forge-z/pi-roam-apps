import { useEffect, useRef, useState } from "react";
import { sources, type Action, type Batch, type Snapshot } from "./contract.ts";
import {
  delayed,
  empty,
  historyLimit,
  intervalMs,
  status,
  update,
  type Monitor,
} from "./core.ts";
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

type Request = Action | "begin" | "sample";
type View = Snapshot | { state: "panel"; now: number; data: Monitor };
type Api = {
  rows: number;
  sample: (begin: boolean) => Promise<Batch>;
  control: (action: Action) => Promise<Snapshot>;
};

export function Panel(api: Api) {
  const [view, show] = useState<View>();
  const [busy, wait] = useState<Request>();
  const [error, fail] = useState(false);
  const [received, setReceived] = useState(0);
  const [clock, tick] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  const rpc = useRef(api);
  rpc.current = api;
  async function request(action: Request) {
    if (pending.current && action !== "stop") return;
    const id = ++generation.current;
    const started = Date.now();
    pending.current = true;
    wait(action);
    fail(false);
    try {
      if (action === "stop") show(undefined);
      if (action === "stop" && view?.state === "panel") action = "status";
      let next: View;
      if (action === "begin" || action === "sample") {
        const batch = await rpc.current.sample(action === "begin");
        const old =
          action === "sample" && view?.state === "panel" ? view.data : empty();
        next = { state: "panel", now: batch.now, data: update(old, batch) };
      } else next = await rpc.current.control(action);
      if (id !== generation.current) return;
      // Use the server's clock and include the request time. Reading a cached
      // watch must not refresh the timestamp of the last worker check.
      setReceived(started);
      tick(Date.now());
      show(next);
    } catch {
      if (id === generation.current) {
        show(undefined);
        fail(true);
      }
    } finally {
      if (id === generation.current) {
        pending.current = false;
        wait(undefined);
      }
    }
  }
  useEffect(() => {
    void request("status");
    return () => {
      generation.current++;
      pending.current = false;
    };
  }, []);
  useEffect(() => {
    if (!view || view.state === "off" || view.state === "full") return;
    const poll = () => {
      tick(Date.now());
      if (!document.hidden)
        void request(view.state === "panel" ? "sample" : "status");
    };
    const timer = setInterval(poll, intervalMs);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [view]);
  return (
    <PanelView
      rows={api.rows}
      view={view}
      busy={busy}
      error={error}
      age={clock - received}
      request={request}
    />
  );
}

export function PanelView({
  rows = historyLimit,
  view,
  busy,
  error,
  age,
  request,
}: {
  rows?: number;
  view: View | undefined;
  busy: Request | undefined;
  error: boolean;
  age: number;
  request: (action: Request) => void;
}) {
  const data = view?.data;
  const panel = view?.state === "panel";
  const now = (view?.now ?? 0) + age;
  const stale = age < 0 || !data || delayed(data.now, now);
  return (
    <section className={css.panel} aria-label="Health">
      <h2>Tool results</h2>
      <p>
        Two consecutive errors from the same tool within 15 minutes count as an
        incident. A later success records recovery. Neither proves a service
        outage or availability.
      </p>
      {!view ? (
        error ? (
          <>
            <p role="alert">
              Monitoring status unknown. Check the connection and make sure this
              session is owner-only. Refresh to verify whether continuous
              monitoring is on.
            </p>
            <button onClick={() => request("status")}>Refresh</button>
          </>
        ) : (
          <p role="status">
            {busy === "stop" ? "Stopping…" : "Checking monitoring status…"}
          </p>
        )
      ) : !data && view.state !== "starting" ? (
        <>
          <p role="status">
            Continuous monitoring is off for this session. Current tool status
            unknown.
          </p>
          <p>
            Watch new results in this private session’s main conversation.
            Top-level tools only: {sources.join(", ")}. Calls inside code mode
            are not measured separately. No probes, AI or notifications.
          </p>
          <h3>Panel only</h3>
          <p>Closing this panel clears its results.</p>
          <button disabled={!!busy} onClick={() => request("begin")}>
            Start observing
          </button>
          <h3>Continuous</h3>
          <p>
            Check every 30 seconds even with the panel closed. Keep tool status,
            counts and up to {historyLimit} transitions in local server memory.
            Up to four sessions per Pi. Stop and clear here before sharing. Loss
            of privacy, check failures or a server restart stop monitoring and
            clear results.
          </p>
          {view.state === "full" && (
            <p role="alert">
              Four sessions are already monitored. Open Health in one of them
              and stop monitoring there first.
            </p>
          )}
          <div className={css.controls}>
            <button disabled={!!busy} onClick={() => request("start")}>
              {busy === "start" ? "Starting…" : "Start continuous monitoring"}
            </button>
            <button disabled={!!busy} onClick={() => request("status")}>
              Refresh
            </button>
          </div>
        </>
      ) : (
        <>
          <h3>{panel ? "Panel only" : "Continuous monitoring"}</h3>
          <p>
            {panel
              ? "Closing this panel clears its results."
              : "Checks continue on the local server when you close this panel. Stop before sharing."}
          </p>
          <div className={css.controls}>
            <button
              disabled={!!busy}
              onClick={() => request(panel ? "sample" : "status")}
            >
              {busy ? "Checking…" : "Refresh"}
            </button>
            <button onClick={() => request("stop")}>Stop &amp; clear</button>
          </div>
          {!data ? (
            <p role="status">Starting… Current status unknown.</p>
          ) : (
            <>
              <p role="status">
                {stale && "Update delayed. Current status unknown. "}
                Last checked {time(data.now)}
                <br />
                {data.observed} results · {data.skipped} skipped · {data.gaps}{" "}
                gaps
              </p>
              {data.gaps > 0 && (
                <p>
                  Coverage incomplete. Streaks reset at missing or inconsistent
                  evidence.
                </p>
              )}
              {sources.map((source) => {
                const signal = data.signals[source];
                const state = stale ? "unknown" : status(signal, now);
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
                  {panel
                    ? "Checks every 30 seconds while visible."
                    : "Refresh shows the latest scheduled check."}{" "}
                  Results older than 15 minutes are unknown. Only top-level
                  results count.
                </small>
              </p>
              <h3>Recent transitions</h3>
              {!data.history.length && <p>No incidents observed.</p>}
              {data.history.slice(0, rows).map(({ source, state, at }, i) => (
                <article key={i}>
                  <div className={css.row}>
                    <strong>{source}</strong>
                    <span>
                      {state === "incident" ? "Incident" : "Recovery"}
                    </span>
                  </div>
                  <small>{time(at)}</small>
                </article>
              ))}
              <p>
                <small>
                  Last {rows} transitions{" "}
                  {panel ? "in this panel only" : "in local server memory"}.
                </small>
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
