import { useEffect, useRef, useState } from "react";
import { useHeld, useAction } from "@earendil-works/pi-roam/v1/web";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { Setup, type Status, type Action } from "./route.ts";
import css from "./web.module.css";
const none = [] as const;
export function Automatic({ session }: { session: SessionId }) {
  const hold = useHeld(Setup, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  const [status, set] = useState<Status>(),
    [pick, select] = useState(""),
    [pending, busy] = useState(false),
    [error, warn] = useState(false);
  const lock = useRef(false);
  const backup = status?.choices.find((c) => JSON.stringify(c.ref) === pick);
  async function change(op: Action["op"] = "get") {
    if (!api || lock.current) return;
    if (
      op === "prepare" &&
      (!backup ||
        !window.confirm(
          `Prepare ${status?.primary} with ${backup.label} as reserve? Create one private virtual provider and two empty archived subagent slots for model selection (no tools or tasks). No sign-in or model switch. The pair is fixed for this session.`,
        ))
    )
      return;
    if (
      op === "enable" &&
      !window.confirm(
        `Enable automatic fallback for future eligible main chat requests in this session? After an explicit usage limit on ${status?.primary}, send the conversation, memory context and tool results to ${status?.reserve}. That model may continue using your tools and incur charges. Approval persists until paused.`,
      )
    )
      return;
    lock.current = true;
    busy(true);
    warn(false);
    try {
      const r = await act.overlap((ctx) =>
        api.change(
          {
            op,
            expected: status?.revision,
            reserve: op === "prepare" ? backup?.ref : undefined,
          },
          ctx,
        ),
      );
      if (r.kind !== "done") throw Error();
      set(r.value);
      select("");
    } catch {
      set(undefined);
      warn(true);
    } finally {
      busy(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    if (api) void change();
  }, [!!api]);
  if (!api) return null;
  return (
    <section className={css.box}>
      <strong>Automatic fallback · Preview</strong>
      {status && (
        <>
          <p>
            {status.enabled
              ? status.selected
                ? "Enabled"
                : "Armed · route not selected"
              : "Off"}{" "}
            · Private main chat
          </p>
          <p>
            Primary
            <br />
            <bdi>
              {status.primary ||
                "Choose a standard model with at least 128k context first."}
            </bdi>
          </p>
          {status.configured ? (
            <>
              <p>
                Reserve
                <br />
                <bdi>{status.reserve || "Unavailable"}</bdi>
              </p>
              {!status.selected && (
                <p>
                  To use this pair, select Pi Fallback • Auto in the main model
                  picker. This changes the session default. Refresh here after
                  switching.
                </p>
              )}
              {status.enabled ? (
                <button
                  disabled={pending}
                  onClick={() => void change("disable")}
                >
                  Pause fallback
                </button>
              ) : (
                <button
                  disabled={
                    pending ||
                    !status.selected ||
                    !status.primary ||
                    !status.reserve
                  }
                  onClick={() => void change("enable")}
                >
                  Review &amp; enable
                </button>
              )}
            </>
          ) : (
            <>
              <label>
                Reserve model
                <select
                  disabled={pending}
                  value={pick}
                  onChange={(e) => select(e.target.value)}
                >
                  <option value="">Choose a model</option>
                  {status.choices.map((c) => (
                    <option
                      key={JSON.stringify(c.ref)}
                      value={JSON.stringify(c.ref)}
                    >
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={pending || !status.primary || !backup}
                onClick={() => void change("prepare")}
              >
                Prepare pair
              </button>
            </>
          )}
          <p>
            Text only · 128k context · Original effort where supported. The
            picker shows a virtual model, not a price quote. Actual provider
            rates apply. Only eligible interactive turns can switch. Other
            requests use the primary. Switch back to a regular model before
            removing the plugin.
          </p>
        </>
      )}
      {error && (
        <p role="alert">
          Check access, model slots and session state before retrying.
        </p>
      )}
      <button disabled={pending} onClick={() => void change()}>
        {pending ? "Checking…" : "Refresh pair"}
      </button>
    </section>
  );
}
