import { useEffect, useRef, useState } from "react";
import type { Command, State, Budget } from "./contract.ts";
import { defaults } from "./core.ts";
import css from "./web.module.css";
export function Editor({ send }: { send: (c: Command) => Promise<State> }) {
  const [state, set] = useState<State>(),
    [limits, change] = useState<Budget>(defaults),
    [pending, busy] = useState(false),
    [error, warn] = useState("");
  const serial = useRef(0),
    lock = useRef(false),
    latest = useRef(send);
  latest.current = send;
  async function act(action: Command["action"] = "get") {
    if (lock.current && action === "get") return;
    if (
      action === "start" &&
      (!state?.ready ||
        !window.confirm(
          `Start work on this checklist in the main conversation? Up to ${limits.turns} turns. Time (${limits.minutes} min) and token (${limits.tokens}) thresholds are checked between turns. Tools and credits may be used even with this pane closed.`,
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
        limits: action === "start" ? limits : undefined,
      });
      if (serial.current === n) {
        set(result);
        warn("");
      }
    } catch {
      if (serial.current === n) {
        warn(
          "Check access and the main conversation. Refresh before retrying.",
        );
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
              <span>{state.strikes} / 3 without progress</span>
              {active && <span>{Math.ceil(state.seconds / 60)} min left</span>}
            </div>
          )}
          <p role="status">{state.reason}</p>
          {state.goal && (
            <>
              <strong>{state.goal}</strong>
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
                      change({ ...limits, [k]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
              <small>
                Approve only low-risk tasks. Uses the main agent and its tools.
                Thresholds apply between turns. Three turns without a completed
                step block further work.
              </small>
              <button disabled={pending}>Review & start</button>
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
