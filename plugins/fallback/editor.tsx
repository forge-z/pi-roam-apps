import { useState, useEffect, useRef } from "react";
import type { State, Command } from "./contract.ts";
import css from "./web.module.css";

export function useReview<T>() {
  const [state, set] = useState<T>();
  const [phase, show] = useState<"idle" | "pending" | "error">("idle");
  const lock = useRef(false);
  async function run(send: () => Promise<T>, question?: string) {
    if (lock.current || (question !== undefined && !window.confirm(question)))
      return;
    lock.current = true;
    show("pending");
    try {
      set(await send());
      show("idle");
    } catch {
      set(undefined);
      show("error");
    } finally {
      lock.current = false;
    }
  }
  return { state, run, pending: phase === "pending", error: phase === "error" };
}

export function modelLine(label: string, value: string) {
  return (
    <p>
      {label}
      <br />
      <bdi>{value}</bdi>
    </p>
  );
}

export function Editor({ send }: { send: (c: Command) => Promise<State> }) {
  const { state, run, pending, error } = useReview<State>();
  function act(resume = false) {
    if (!resume) return run(() => send({ action: "get" }));
    if (state?.status !== "ready") return;
    return run(
      () => send({ action: "resume", revision: state.revision }),
      `Send the current conversation, including previous tool results, to ${state.target}? Charges may apply. Continue for an answer only. This does not restore your previous model.`,
    );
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
          {modelLine("Current model", state.target)}
          {state.source && modelLine("Interrupted model", state.source)}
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
