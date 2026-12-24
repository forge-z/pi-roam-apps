import { useState, useEffect } from "react";
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useAction } from "@earendil-works/pi-roam/v1/web";
import { BotControls, type Choice, type Status } from "./bots.ts";
const none = [] as const;
export function TelegramDefaults({
  workspace,
  linked,
}: {
  workspace: WorkspaceId;
  linked: boolean;
}) {
  const hold = useHeld(BotControls, { session: workspace as SessionId }, none);
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const [state, set] = useState<Status>();
  const [error, failed] = useState(false);
  const [busy, lock] = useState(false);
  useEffect(() => {
    if (api) void change("get");
  }, [!!api]);
  if (!api)
    return (
      <p>
        {hold.kind === "ready"
          ? "Telegram settings unavailable."
          : "Waiting for owner access…"}
      </p>
    );
  async function change(choice: Choice) {
    if (!api || busy) return;
    if (
      choice === "enable" &&
      !confirm(
        "Enable private memory for ALL current and future verified bots on this Telegram account? Each bot gets its own separate memory.",
      )
    )
      return;
    if (
      (choice === "clear" || choice === "erase") &&
      !confirm(
        choice === "erase"
          ? "Disable and delete all inherited bot memories?"
          : "Delete inherited memory for this bot?",
      )
    )
      return;
    lock(true);
    failed(false);
    try {
      const result = await action.run((ctx) =>
        api.change({ action: choice, expected: state?.revision }, ctx),
      );
      if (result.kind !== "done") throw Error();
      set(result.value);
    } catch {
      set(undefined);
      failed(true);
    } finally {
      lock(false);
    }
  }
  const button = (choice: Choice, label: string) => (
    <button disabled={busy} onClick={() => void change(choice)}>
      {label}
    </button>
  );
  return (
    <section>
      <div className="line">
        <b>Telegram memory</b>
        {button("get", "Refresh")}
      </div>
      <p>
        Each private bot keeps separate notes. Dream only reviews notebooks.
      </p>
      {error && <p role="alert">Could not load settings. Refresh to retry.</p>}
      {!state && !error && <p>Loading…</p>}
      {state && (
        <>
          <div className="card">
            <div className="line">
              <b>All bots · {state.enabled ? "On" : "Off"}</b>
              {state.suffix && <small>Account •••{state.suffix}</small>}
            </div>
            <p>Default for current and future verified bots on this account.</p>
            {state.enabled ? (
              button("disable", "Turn off default")
            ) : state.paired ? (
              button("enable", "Enable for all bots")
            ) : (
              <small>Open a paired private session to enable.</small>
            )}
          </div>
          {state.matches && (
            <div className="card">
              <div className="line">
                <b>
                  This bot ·{" "}
                  {linked ? "Notebook link" : state.paused ? "Paused" : "On"}
                </b>
                <small>{state.count}/100 bot notes</small>
              </div>
              {linked ? (
                <p>An individual link takes priority. Manage it in Settings.</p>
              ) : null}
              {state.paused
                ? button("resume", "Resume default here")
                : button("pause", "Pause default here")}
            </div>
          )}
          <details>
            <summary>Data controls</summary>
            <p>
              Turning off the default keeps saved notes. Erasing bot notes does
              not delete notebooks or chats.
            </p>
            {state.matches &&
              !!state.count &&
              button("clear", "Clear this bot")}
            {button("erase", "Turn off and erase all bot notes")}
          </details>
        </>
      )}
    </section>
  );
}
