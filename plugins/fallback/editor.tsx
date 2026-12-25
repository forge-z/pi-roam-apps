import { useState, useEffect, useRef } from "react";
import type { State, Command } from "./contract.ts";
import css from "./web.module.css";
export function Editor({ send }: { send: (c: Command) => Promise<State> }) {
  const [state, set] = useState<State>(),
    [pending, busy] = useState(false),
    [error, warn] = useState(false),
    lock = useRef(false);
  async function act(resume = false) {
    if (lock.current) return;
    if (
      resume &&
      (!state ||
        state.status !== "ready" ||
        !window.confirm(
          `Send the current conversation, including previous tool results, to ${state.target}? Charges may apply. Continue for an answer only. This does not restore your previous model.`,
        ))
    )
      return;
    lock.current = true;
    busy(true);
    warn(false);
    try {
      set(
        await send(
          resume
            ? { action: "resume", revision: state!.revision }
            : { action: "get" },
        ),
      );
    } catch {
      set(undefined);
      warn(true);
    } finally {
      lock.current = false;
      busy(false);
    }
  }
  useEffect(() => {
    void act();
  }, []);
  return (
    <section className={css.box}>
      <strong>Answer recovery</strong>
      <p>Private main conversation · Manual only</p>
      {state && (
        <>
          <p>
            Current model
            <br />
            <bdi>{state.target}</bdi>
          </p>
          {state.source && (
            <p>
              Interrupted model
              <br />
              <bdi>{state.source}</bdi>
            </p>
          )}
          <p role="status">
            {
              {
                unavailable: "No eligible usage-limit interruption found.",
                switch:
                  "Choose a different model in the main conversation, then refresh. Changing it also changes the session default.",
                ready:
                  "Review the unfinished work first. Recovery uses the existing context and blocks tool calls. You may need to finish outstanding steps yourself.",
                started:
                  "Continuation submitted. Check the main conversation. Switch back manually when ready.",
              }[state.status]
            }
          </p>
          {state.status === "ready" && (
            <button disabled={pending} onClick={() => void act(true)}>
              Review &amp; continue
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert">
          Could not verify state. Check the conversation before trying again.
        </p>
      )}
      <button disabled={pending} onClick={() => void act()}>
        {pending ? "Checking…" : "Refresh"}
      </button>
    </section>
  );
}
