import { useEffect, useState } from "react";
import { type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import {
  useAction,
  useHeld,
  useMe,
  useThings,
} from "@earendil-works/pi-roam/v1/web";
import { History, kinds, Tools, type Entry } from "./contract.ts";
import css from "./web.module.css";

const unavailable =
  "Open Cron history as the owner in a private session with Scheduler and a verified Telegram pairing enabled.";
const titles: Record<Entry["kind"], string> = {
  reminder: "Reminder",
  main: "AI · main chat",
  isolated: "AI · isolated",
  watch: "Delivery watch",
  diagnostic: "Diagnostic · isolated",
  legacy: "Earlier run · mode unknown",
};
const states: Record<Entry["status"], string> = {
  unknown: "Outcome unknown",
  sent: "Sent to Telegram",
  failed: "Send failed",
  claimed: "Claimed · dispatch unconfirmed",
  skipped: "Skipped",
  answered: "Final answer received",
  silent: "Silent final answer",
  changed: "Session changed · result unknown",
  unconfirmed: "No confirmed answer",
  uncertain: "Delivery uncertain",
  paused: "Watch paused",
  expired: "Watch expired",
  clear: "No new delivery failures",
};
function outcome({ dispatched, status }: Entry) {
  if (!dispatched) return states[status];
  return (
    "Dispatched · " + (status === "claimed" ? "result unknown" : states[status])
  );
}
export function CronHistory({ session }: { session: SessionId }) {
  const me = useMe();
  const list = useThings(session, { kind: Tools });
  if (
    me?.kind !== "person" ||
    !me.owner ||
    list.kind !== "ready" ||
    !list.rows.some((r) => r.available && r.letIn && !r.hidden && !r.blocked)
  )
    return <p className={css.panel}>{unavailable}</p>;
  return <Recent key={`${session}:${me.person}`} session={session} />;
}
function Recent({ session }: { session: SessionId }) {
  const hold = useHeld(History, { session }, []);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const { overlap, pending } = useAction(api);
  const [events, set] = useState<readonly Entry[] | null>();
  const [refresh, reload] = useState(0);
  const [filter, choose] = useState("");
  const [limit, show] = useState(10);
  useEffect(() => {
    set(undefined);
    if (!api) return;
    let active = true,
      request = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      clearTimeout(timer);
      const id = ++request;
      if (document.hidden) return set(undefined);
      const result = await overlap((ctx) =>
        api!.recent({}, withAbortSignal(AbortSignal.timeout(10000), ctx)),
      );
      if (!active || id !== request) return;
      set(
        result.kind === "done" && result.value.available
          ? result.value.events
          : null,
      );
      timer = setTimeout(read, 15000);
    }
    void read();
    document.addEventListener("visibilitychange", read);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [api, overlap, refresh]);
  const rows = events?.filter((row) => !filter || row.kind === filter);
  const time = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
  return (
    <section className={css.panel} aria-label="Cron history">
      <header>
        <strong>Recent runs</strong>
        <button disabled={pending || !api} onClick={() => reload(refresh + 1)}>
          Refresh
        </button>
      </header>
      {!api || !rows ? (
        <p role="status">
          {api && events === undefined ? "Loading…" : unavailable}
        </p>
      ) : (
        <>
          <small>
            Latest 50 records for this pairing. Local claim or check time.
            Dispatch doesn’t confirm completion, and an answer doesn’t prove
            success or delivery.
          </small>
          <label>
            Type{" "}
            <select
              value={filter}
              onChange={(event) => {
                choose(event.target.value);
                show(10);
              }}
            >
              <option value="">All types</option>
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {titles[kind]}
                </option>
              ))}
            </select>
          </label>
          {!rows.length ? (
            <p role="status">
              {filter ? "No matching runs." : "No runs recorded yet."}
            </p>
          ) : (
            <ol>
              {rows.slice(0, limit).map((row, i) => (
                <li key={i}>
                  <div>
                    <strong>{titles[row.kind]}</strong>
                    <time dateTime={new Date(row.at).toISOString()}>
                      {time.format(row.at)}
                    </time>
                  </div>
                  {outcome(row)}
                </li>
              ))}
            </ol>
          )}
          {limit < rows.length && (
            <button onClick={() => show(limit + 10)}>
              Show more ({rows.length - limit} remaining)
            </button>
          )}
        </>
      )}
    </section>
  );
}
