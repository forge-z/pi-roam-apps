import { useEffect, useRef, useState } from "react";
import type { Command, State, Mode, Source } from "./contract.ts";
import css from "./web.module.css";
const time = (s: string) =>
  new Date(s).toLocaleString(undefined, {
    timeZone: "America/Sao_Paulo",
    dateStyle: "medium",
    timeStyle: "short",
  });
const hints: Record<string, string> = {
  waiting:
    "No confirmed return after 15 minutes. Work may still be running. Check the main session.",
  interrupted:
    "Open the main session for the result. This does not mean the work failed.",
  uncertain:
    "Check Telegram and the main session before acting. No message will be resent.",
  deadline: "Review the deadline and decide what needs to happen next.",
  reply: "Check the original conversation for a reply before following up.",
  blocked: "Check what is blocking this task in Tasks.",
  stalled: "No progress observed for 24h. Resume or pause it in Tasks.",
};
const names = { returns: "Delegated returns", tasks: "Tasks", goals: "Goals" };
const hintsBySource = {
  returns:
    "Review new pending returns after 15 minutes and interrupted or uncertain deliveries. Requires Telegram follow-ups. No replay.",
  tasks:
    "Review blocked tasks and those unchanged for 24 hours. No task edits.",
  goals:
    "Show this session’s latest owner review and deadline here only. No alerts or execution.",
};
export function Editor({ send }: { send: (c: Command) => Promise<State> }) {
  const [s, set] = useState<State>(),
    [message, say] = useState("Loading…"),
    [title, label] = useState(""),
    [due, when] = useState(""),
    [reply, toggle] = useState(false),
    [lead, windowHours] = useState<NonNullable<Command["lead"]>>("24"),
    [extra, extraAlert] = useState(false),
    [busy, wait] = useState(false);
  const rpc = useRef(send);
  rpc.current = send;
  const lock = useRef(false);
  async function act(
    action: Command["action"],
    id?: string,
    delay?: Command["delay"],
    option?: { source: Source; mode: Mode; expected: string; index: number },
  ) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    try {
      const data = await rpc.current({
        action,
        ...(action !== "get" && s ? { revision: s.revision } : {}),
        ...option,
        ...(delay ? { delay } : {}),
        ...(id ? { id } : {}),
        ...(action === "add"
          ? {
              title,
              due,
              lead,
              overdueAlert: !!s?.alerts && lead !== "0" && extra,
              topic: reply ? "reply" : "deadline",
            }
          : {}),
      });
      set(data);
      if (!data.alerts) extraAlert(false);
      say(data.message);
      if ((action === "add" || action === "clear") && !data.message) {
        windowHours("24");
        extraAlert(false);
        label("");
        when("");
      }
    } catch {
      set(undefined);
      say("Open Proactive in a private owner session.");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    void act("get");
    const timer = setInterval(() => {
      if (!document.hidden) void act("get");
    }, 60000);
    return () => {
      clearInterval(timer);
    };
  }, []);
  function setting(
    source: Source,
    level: NonNullable<State["settings"]>["rows"][number]["levels"][number],
    mode: Mode,
  ) {
    if (!s?.settings || s.paused || lock.current) return;
    const { action, label, index } = level;
    if (
      (action === "place" || action === "universal") &&
      !confirm(
        `Set ${names[source]} to ${mode === "default" ? "Inherit" : mode === "on" ? "On" : "Off"} at ${label}? This affects current and future ${action === "place" ? "enabled private chats in this scope" : "private bots with verified alerts on this Telegram account"}. More specific choices still win. Off clears the local review. This does not authorize alerts.\n\n${hintsBySource[source]}`,
      )
    )
      return;
    void act(action, undefined, undefined, {
      source,
      mode,
      index,
      expected: s.settings.version,
    });
  }
  const ready = s?.items.filter((i) => i.ready) ?? [];
  function card(i: State["items"][number]) {
    const result = i.id.startsWith("return:");
    const task = result || i.kind === "blocked" || i.kind === "stalled";
    return (
      <article key={i.id}>
        <small>
          {i.overdue && <b>Overdue · </b>}
          {result ? "Telegram" : task ? "Tasks" : "Manual"} · {i.kind} ·{" "}
          {time(i.due)} {i.snoozed ? " · Snoozed" : ""}
        </small>
        <strong>{i.title}</strong>
        <p>{hints[i.kind]}</p>
        {(i.snoozed || (!s?.paused && !i.ready)) && (
          <small className={css.review}>Review · {time(i.review)}</small>
        )}
        {i.overdueAlert && (
          <button onClick={() => act("cancelExtra", i.id)}>
            Cancel overdue alert
          </button>
        )}
        {i.ready && (
          <>
            <button onClick={() => act("snooze", i.id)}>Snooze 4h</button>
            <button onClick={() => act("snooze", i.id, "tomorrow")}>
              Tomorrow 09:00
            </button>
          </>
        )}
        <button onClick={() => act(task ? "dismiss" : "done", i.id)}>
          {task ? "Dismiss" : "Done"}
        </button>
      </article>
    );
  }
  return (
    <section className={css.panel}>
      <fieldset disabled={busy}>
        <header>
          <strong>Proactive</strong>
          <button onClick={() => act("get")}>Refresh</button>
        </header>
        <div role="status">{message}</div>
        {s && !s.enabled && (
          <>
            <p>
              Keep a private list of deadlines and pending replies in this
              session. No transcript scanning, AI calls or automatic follow-up
              messages. Existing Tasks and Goals defaults may apply. Alerts
              require separate approval.
            </p>
            <button onClick={() => act("enable")}>
              Enable for this session
            </button>
          </>
        )}
        {s?.enabled && (
          <>
            <p>
              <button onClick={() => act(s.paused ? "resume" : "pause")}>
                {s.paused ? "Resume" : "Pause"}
              </button>{" "}
              {s.paused ? "Checks paused" : `${ready.length} to review`} · São
              Paulo time
            </p>
            {s.settings && (
              <details>
                <summary>Source defaults</summary>
                <p>
                  For each source, the last On or Off wins. Inherit follows
                  changes above. Defaults only apply in enabled private chats.
                </p>
                {!s.settings.rows.some((row) =>
                  row.levels.some((level) => level.label === "Global"),
                ) && (
                  <p>
                    Inherit things is off here or above. Higher place defaults
                    do not apply.
                  </p>
                )}
                <small>
                  Tasks and Goals need no Telegram connection. Tasks and returns
                  can count toward separately authorized alerts. Resume to edit
                  paused chats.
                </small>
                {s.settings.rows.map(({ source, levels, origin, on }) => (
                  <article key={source}>
                    <strong>
                      {names[source]} ·{" "}
                      {s.paused ? "Paused" : on ? "On" : "Off"} · {origin}
                    </strong>
                    <small>
                      {hintsBySource[source]}{" "}
                      {source === "tasks"
                        ? s.source
                        : source === "returns"
                          ? on && !s.returns
                            ? "Waiting for follow-ups"
                            : s.returnSource
                          : ""}
                    </small>
                    <div className={css.sources}>
                      {levels.map((level) => (
                        <label key={level.action + level.index}>
                          {level.label}
                          <select
                            aria-label={names[source] + " · " + level.label}
                            disabled={s.paused}
                            value={level.mode}
                            onChange={(e) =>
                              setting(source, level, e.target.value as Mode)
                            }
                          >
                            <option
                              value="default"
                              disabled={
                                source === "returns" &&
                                level.action === "universal"
                              }
                            >
                              {level.label === "Global" ||
                              (source === "returns" &&
                                level.action === "universal")
                                ? "Not set"
                                : "Inherit"}
                            </option>
                            <option value="on">On</option>
                            <option value="off">Off</option>
                          </select>
                        </label>
                      ))}
                    </div>
                  </article>
                ))}
              </details>
            )}
            {s.suspended && (
              <p role="status">
                Pairing unavailable or changed. Source checks are suspended.
                Check Telegram before reconnecting alerts.
              </p>
            )}
            {s.goals && !s.paused && (
              <article>
                <strong>
                  Goals ·{" "}
                  {s.objective?.outcome === "None"
                    ? "No retained objective"
                    : (s.objective?.outcome ?? "Unknown")}
                  {s.objective?.overdue &&
                    (s.objective.outcome === "Verified"
                      ? " · Late"
                      : " · Overdue")}
                </strong>
                {s.objective?.due && (
                  <small>Deadline · {time(s.objective.due)}</small>
                )}
                <p>
                  {s.objective?.outcome === "Unverified"
                    ? "Checklist reported complete. Check the result in Goals."
                    : s.objective?.outcome === "Pending"
                      ? "Awaiting checklist completion. Review progress in Goals."
                      : s.objective?.outcome === "Verified"
                        ? "Confirmed by owner."
                        : s.objective?.outcome === "None"
                          ? "No review in memory. This does not confirm success."
                          : "No confirmed outcome. Check Goals and the original work."}
                </p>
              </article>
            )}
            {ready.some((i) => i.overdue || i.kind === "blocked") && (
              <strong>
                {ready.filter((i) => i.kind === "blocked").length} blocked ·{" "}
                {ready.filter((i) => i.overdue).length} overdue
              </strong>
            )}
            {ready.slice(0, 3).map(card)}
            {ready.length > 3 && (
              <details>
                <summary>More to review</summary>
                {ready.slice(3).map(card)}
              </details>
            )}
            <details>
              <summary>
                Upcoming & snoozed · {s.items.length - ready.length}
              </summary>
              {s.items.filter((i) => !i.ready).map(card)}
            </details>
            <details>
              <summary>New follow-up</summary>
              <label>
                Topic
                <select
                  value={reply ? "reply" : "deadline"}
                  onChange={(e) => toggle(e.target.value === "reply")}
                >
                  <option value="deadline">Deadline</option>
                  <option value="reply">Waiting for reply</option>
                </select>
              </label>
              <label>
                Title
                <input
                  value={title}
                  maxLength={120}
                  placeholder="No secrets"
                  onChange={(e) => label(e.target.value)}
                />
              </label>
              <label>
                Due · São Paulo
                <input
                  type="datetime-local"
                  value={due}
                  onChange={(e) => when(e.target.value)}
                />
              </label>
              <label>
                Start review
                <select
                  value={lead}
                  onChange={(e) => {
                    windowHours(e.target.value as NonNullable<Command["lead"]>);
                    extraAlert(false);
                  }}
                >
                  <option value="0">At due time</option>
                  <option value="4">4 hours before</option>
                  <option value="24">1 day before</option>
                  <option value="48">2 days before</option>
                </select>
              </label>
              {s.alerts && lead !== "0" && (
                <label>
                  <input
                    type="checkbox"
                    checked={extra}
                    onChange={(e) => extraAlert(e.target.checked)}
                  />{" "}
                  One extra count-only alert if overdue
                </label>
              )}
              <small>
                Reviews are approximate. Snoozing delays review, not the
                deadline.
              </small>
              <br />
              <button
                disabled={!title.trim() || !due}
                onClick={() => act("add")}
              >
                Track
              </button>
            </details>
            <details>
              <summary>Sources & alerts</summary>
              <p>Telegram · {s.alerts ? "On" : "Off"}</p>
              <small>
                Send a count only to the single verified private pairing,
                08:00–20:00. At most once every four hours. Background checks
                require Scheduler 0.3.1+.
              </small>
              <br />
              <button
                onClick={() => {
                  if (
                    s.alerts ||
                    confirm(
                      "Allow count-only alerts to this session’s paired Telegram chat and apply this account’s source defaults?",
                    )
                  )
                    void act(s.alerts ? "alertsOff" : "alertsOn");
                }}
              >
                {s.alerts ? "Turn off alerts" : "Enable alerts"}
              </button>
              {!s.settings?.rows.some((row) => row.source === "returns") &&
                !s.suspended && (
                  <>
                    <p>Delegated returns · {s.returnSource}</p>
                    <small>
                      Review new pending returns after 15 minutes and
                      interrupted or uncertain deliveries. Includes count-only
                      alerts. No replay or conversation access.
                    </small>
                    <br />
                    <button
                      disabled={!s.returns && (!s.alerts || s.paused)}
                      onClick={() =>
                        act(s.returns ? "returnsOff" : "returnsOn")
                      }
                    >
                      {s.returns ? "Disconnect returns" : "Connect returns"}
                    </button>
                  </>
                )}
              <hr />
              <button
                onClick={() => {
                  if (
                    confirm(
                      "Stop checks and delete this session’s follow-ups and settings?",
                    )
                  )
                    void act("clear");
                }}
              >
                Disable & clear
              </button>
            </details>
          </>
        )}
      </fieldset>
    </section>
  );
}
