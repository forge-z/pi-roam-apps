import { useEffect, useRef, useState } from "react";
import {
  sources,
  type Action,
  type Batch,
  type Reading,
  type Snapshot,
} from "./contract.ts";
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
  resources?: () => Promise<Reading>;
  sample: (begin: boolean) => Promise<Batch>;
  control: (action: Action) => Promise<Snapshot>;
};

export function Panel(api: Api) {
  const [view, show] = useState<View>();
  const [busy, wait] = useState<Request>();
  const [error, fail] = useState(false);
  const [received, setReceived] = useState(0);
  const [clock, tick] = useState(0);
  const pending = useRef<symbol | null>(null);
  const rpc = useRef(api);
  rpc.current = api;
  async function request(action: Request) {
    if (pending.current && action !== "stop") return;
    const id = Symbol(action);
    const started = Date.now();
    pending.current = id;
    wait(action);
    fail(false);
    if (action === "stop") {
      show(undefined);
      if (view?.state === "panel") action = "status";
    }
    let next: View | undefined;
    try {
      if (action === "begin" || action === "sample") {
        const batch = await rpc.current.sample(action === "begin");
        const old =
          action === "sample" && view?.state === "panel" ? view.data : empty();
        next = { state: "panel", now: batch.now, data: update(old, batch) };
      } else next = await rpc.current.control(action);
    } catch {
      next = undefined;
    }
    if (id !== pending.current) return;
    pending.current = null;
    if (next) {
      // Use the server's clock and include the request time. Reading a cached
      // watch must not refresh the timestamp of the last worker check.
      setReceived(started);
      tick(Date.now());
    } else fail(true);
    show(next);
    wait(undefined);
  }
  useEffect(() => {
    void request("status");
    return () => {
      pending.current = null;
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
      resources={api.resources}
      view={view}
      busy={busy}
      error={error}
      age={clock - received}
      request={request}
    />
  );
}

type Check = Reading | "pending" | "failed" | undefined;
function ResourceCheck({ read }: { read: () => Promise<Reading> }) {
  const [result, show] = useState<Check>();
  async function check() {
    show("pending");
    try {
      show(await read());
    } catch {
      show("failed");
    }
  }
  return (
    <ResourceView result={result} check={check} clear={() => show(undefined)} />
  );
}

export function ResourceView({
  result,
  check,
  clear,
}: {
  result: Check;
  check: () => void;
  clear: () => void;
}) {
  const reading = typeof result === "object" ? result : undefined;
  return (
    <article>
      <h2>Pi server</h2>
      <p>
        Check CPU, RAM and disk once. Tool monitoring never refreshes this
        snapshot.
      </p>
      <div className={css.controls}>
        <button onClick={check} disabled={result === "pending"}>
          {result === "pending" ? "Checking resources…" : "Check resources"}
        </button>
        {reading && <button onClick={clear}>Clear snapshot</button>}
      </div>
      <div role="status">
        {result === "failed" && (
          <p>Snapshot unavailable. Check the connection and session privacy.</p>
        )}
        {reading && (
          <>
            <p>Snapshot taken {time(reading.at)}</p>
            {(
              [
                ["CPU busy", reading.cpu],
                ["RAM in use", reading.ram],
                ["System disk used", reading.disk],
              ] as const
            ).map(([label, value]) => (
              <div className={css.row} key={label}>
                <span>{label}</span>
                {value === undefined ? (
                  <span>Unavailable</span>
                ) : (
                  <span>
                    <meter aria-hidden="true" min={0} max={100} value={value} />{" "}
                    {value}%
                  </span>
                )}
              </div>
            ))}
            <small>
              CPU over a short sample. RAM includes cache. Closing the panel
              clears this snapshot.
            </small>
          </>
        )}
      </div>
    </article>
  );
}

export function PanelView({
  rows = historyLimit,
  resources,
  view,
  busy,
  error,
  age,
  request,
}: {
  rows?: number;
  resources?: Api["resources"];
  view: View | undefined;
  busy: Request | undefined;
  error: boolean;
  age: number;
  request: (action: Request) => void;
}) {
  function observation(
    source: string,
    state: string,
    note: string,
    key: string | number = source,
  ) {
    return (
      <article key={key}>
        <div className={css.row}>
          <strong>{source}</strong>
          <span>{state}</span>
        </div>
        <small>{note}</small>
      </article>
    );
  }
  const data = view?.data;
  const panel = view?.state === "panel";
  const now = (view?.now ?? 0) + age;
  const stale = age < 0 || !data || delayed(data.now, now);
  return (
    <section className={css.panel} aria-label="Health">
      {view && resources && <ResourceCheck read={resources} />}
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
                return observation(
                  source,
                  labels[state],
                  signal
                    ? `Last result ${time(signal.at)}`
                    : "No result observed",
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
              {data.history
                .slice(0, rows)
                .map(({ source, state, at }, i) =>
                  observation(
                    source,
                    state === "incident" ? "Incident" : "Recovery",
                    time(at),
                    i,
                  ),
                )}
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
