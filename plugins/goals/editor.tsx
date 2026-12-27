import { useEffect, useRef, useState } from "react";
import type { Command, State, Budget } from "./contract.ts";
import { expires, validObjective } from "./core.ts";
import css from "./web.module.css";
export function Editor({
  send,
  suggested,
}: {
  suggested: Budget;
  send: (c: Command) => Promise<State>;
}) {
  const [state, set] = useState<State>(),
    [edited, change] = useState<Partial<Budget>>({}),
    [selected, selectReview] = useState(false),
    [criterion, setCriterion] = useState(""),
    [due, setDue] = useState(""),
    [source, setSource] = useState(""),
    [finding, setFinding] = useState(""),
    [optIn, alerts] = useState(""),
    [pending, busy] = useState(false),
    [error, warn] = useState("");
  const serial = useRef(0),
    lock = useRef(false),
    latest = useRef(send);
  latest.current = send;
  const limits = { ...suggested, ...edited };
  const review = state?.review;
  const notify = !selected && !!state?.telegram && optIn === state.revision;
  async function act(action: Command["action"] = "get") {
    if (lock.current && action === "get") return;
    const objective =
      action === "start" && selected
        ? {
            criterion: criterion.trim(),
            due: Number.isFinite(Date.parse(due))
              ? new Date(due).toISOString()
              : "",
          }
        : undefined;
    if (objective && !validObjective(objective, Date.now())) {
      warn("Enter a success criterion and a future deadline within 24 hours.");
      return;
    }
    if (
      action === "clear" &&
      (!review ||
        !window.confirm(
          `Delete the private review and any evidence for “${review.goal}”? This cannot be undone. Tasks and chat will not change.`,
        ))
    )
      return;
    if (
      action === "verify" &&
      (!review?.canVerify ||
        !window.confirm(
          "Confirm you personally checked this criterion: " +
            review.criterion +
            "\nSource: " +
            source +
            "\nObserved: " +
            finding +
            "\nThis saves your assessment in this private session. It will not start work.",
        ))
    )
      return;
    if (
      action === "start" &&
      (!state?.ready ||
        !window.confirm(
          `Start work on this checklist in the main conversation? Up to ${limits.turns} turns. Time (${limits.minutes} min) and token (${limits.tokens}) thresholds are checked between turns. Tools and credits may be used even with this pane closed.${objective ? `\nOwner review by ${new Date(objective.due).toLocaleString()}: ${objective.criterion}\nSave this private review on the server until one hour after the deadline.` : ""}${review ? "\nStarting deletes the previous review and any evidence." : ""}${notify ? " Send one Telegram status on completion or blockage." : ""}`,
        ))
    )
      return;
    const n = ++serial.current;
    lock.current = true;
    if (action !== "get") busy(true);
    try {
      const result = await latest.current({
        action,
        revision: state?.revision,
        run: state?.run,
        objective,
        evidence: action === "verify" ? { source, finding } : undefined,
        notify: action === "start" ? notify : undefined,
        limits: action === "start" ? limits : undefined,
      });
      if (serial.current === n) {
        if (action === "start" || !result.telegram || !result.ready) alerts("");
        set(result);
        if (!result.ready) selectReview(false);
        if (action !== "get" || result.ready || result.run) warn("");
      }
    } catch {
      if (serial.current === n) {
        warn(
          "Check access and the main conversation. Refresh before retrying.",
        );
        alerts("");
        selectReview(false);
        set(undefined);
      }
    } finally {
      if (serial.current === n) {
        lock.current = false;
        busy(false);
      }
    }
  }
  useEffect(() => {
    void act();
    const timer = setInterval(() => {
      if (!document.hidden) void act();
    }, 4000);
    return () => {
      clearInterval(timer);
      serial.current++;
      lock.current = false;
    };
  }, []);
  useEffect(() => {
    setSource("");
    setFinding("");
    setDue("");
    setCriterion("");
  }, [state?.revision]);
  const active = state?.status === "Active" || state?.status === "Paused";
  return (
    <section className={css.box} aria-label="Goals">
      <header>
        <strong>Goals</strong>
        <span>{state?.status ?? "Unavailable"}</span>
      </header>
      {error && <p role="alert">{error}</p>}
      {state && (
        <>
          {active && (
            <>
              <div className={css.row}>
                {state.status === "Active" ? (
                  <button disabled={pending} onClick={() => void act("pause")}>
                    Pause
                  </button>
                ) : (
                  <button
                    disabled={pending || state.running}
                    onClick={() => void act("resume")}
                  >
                    Resume
                  </button>
                )}
                <button disabled={pending} onClick={() => void act("stop")}>
                  Stop goal
                </button>
              </div>
              <small>
                Stops future turns only. Use Pi Stop to interrupt a running
                turn.
              </small>
            </>
          )}
          {state.run && (
            <div className={css.stats}>
              <b>
                {state.used} / {state.limits.turns} turns
              </b>
              <span>
                {state.spent.toLocaleString()} /{" "}
                {state.limits.tokens.toLocaleString()} tokens
              </span>
              <span>{state.strikes} / 2 without progress</span>
              {active && <span>{Math.ceil(state.seconds / 60)} min left</span>}
            </div>
          )}
          <p role="status">{state.reason}</p>
          {review && (
            <div className={css.stats}>
              <strong>
                Owner review · {review.outcome}
                {review.overdue
                  ? review.verifiedAt
                    ? " · Late"
                    : " · Overdue"
                  : ""}
              </strong>
              <small>
                {review.goal} · Due {new Date(review.due).toLocaleString()}
              </small>
              <p>{review.criterion}</p>
              <small>
                Private · expires{" "}
                {new Date(expires(review.due)).toLocaleString()}
              </small>
              {review.evidence && review.verifiedAt ? (
                <>
                  <small>
                    Owner checked {new Date(review.verifiedAt).toLocaleString()}{" "}
                    · {review.evidence.source}
                  </small>
                  <p>{review.evidence.finding}</p>
                </>
              ) : review.canVerify ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act("verify");
                  }}
                >
                  <small>
                    Check the original result, not just the agent’s report. No
                    secrets. Leave unverified if unsure.
                  </small>
                  <label>
                    Source checked
                    <input
                      type="text"
                      maxLength={120}
                      required
                      value={source}
                      placeholder="Test report"
                      onChange={(e) => setSource(e.target.value)}
                    />
                  </label>
                  <label>
                    Observed result
                    <input
                      type="text"
                      maxLength={240}
                      required
                      value={finding}
                      placeholder="12 checks passed"
                      onChange={(e) => setFinding(e.target.value)}
                    />
                  </label>
                  <button
                    disabled={pending || !source.trim() || !finding.trim()}
                  >
                    Confirm criterion met
                  </button>
                </form>
              ) : (
                <small>
                  {review.outcome === "Pending"
                    ? "Waiting for a matching final step."
                    : "Cannot confirm this result. Review the original work and checklist."}
                </small>
              )}
              {!active && (
                <button disabled={pending} onClick={() => void act("clear")}>
                  Delete review
                </button>
              )}
            </div>
          )}
          {state.goal && (
            <>
              <strong>
                {!active && (state.run || review) ? "Current checklist · " : ""}
                {state.goal}
              </strong>
              <small>
                {state.done} of {state.steps.length} reported complete
                {state.done < state.steps.length
                  ? " · Next: step " + (state.done + 1)
                  : ""}
              </small>
              {active && state.notify && (
                <small>Telegram status requested for this run.</small>
              )}
              <ol>
                {state.steps.map((s, i) => (
                  <li key={i}>
                    {i < state.done ? (
                      <s>{s}</s>
                    ) : i === state.done ? (
                      <b>{s}</b>
                    ) : (
                      s
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
          {state.ready && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act("start");
              }}
            >
              {(
                [
                  ["turns", "Turns", 1, 10],
                  ["minutes", "Minutes", 1, 60],
                  ["tokens", "Tokens", 1000, 500000],
                ] as const
              ).map(([k, label, min, max]) => (
                <label key={k}>
                  {label}
                  <input
                    type="number"
                    inputMode="numeric"
                    min={min}
                    max={max}
                    required
                    value={limits[k] || ""}
                    onChange={(e) =>
                      change({ ...edited, [k]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
              <label>
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={(e) => {
                    selectReview(e.target.checked);
                    alerts("");
                  }}
                />
                Require owner evidence for success
              </label>
              {selected && (
                <div className={css.stats}>
                  <label>
                    Success criterion
                    <input
                      type="text"
                      required
                      maxLength={240}
                      value={criterion}
                      placeholder="All 12 checks pass"
                      onChange={(e) => setCriterion(e.target.value)}
                    />
                  </label>
                  <label>
                    Deadline · local time
                    <input
                      type="datetime-local"
                      required
                      value={due}
                      onChange={(e) => setDue(e.target.value)}
                    />
                  </label>
                  <small>
                    Within 24 hours. The earlier time limit stops new turns.
                    Private review only: not sent to the agent or Telegram. Keep
                    instructions in Tasks. The review survives a restart, not
                    the approval. It expires one hour after the deadline or when
                    you delete it or start another run.
                  </small>
                </div>
              )}
              {!selected && state.telegram && (
                <label>
                  <input
                    type="checkbox"
                    checked={notify}
                    onChange={(e) =>
                      alerts(e.target.checked ? state.revision : "")
                    }
                  />
                  Telegram: completion or blocker only
                </label>
              )}
              <small>
                Approve only low-risk tasks. Uses the main agent and its tools.
                Thresholds apply between turns. Two turns without a completed
                step block further work.
              </small>
              <button disabled={pending}>
                {state.done
                  ? "Review & start at step " + (state.done + 1)
                  : "Review & start"}
              </button>
            </form>
          )}
        </>
      )}
      <button disabled={pending} onClick={() => void act()}>
        Refresh
      </button>
    </section>
  );
}
