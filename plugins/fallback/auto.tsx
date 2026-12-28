import { useEffect, useState } from "react";
import { modelLine, useReview } from "./editor.tsx";
import { useHeld, useAction } from "@earendil-works/pi-roam/v1/web";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { Setup, type Status, type Action } from "./route.ts";
import css from "./web.module.css";
const none = [] as const;
export function Automatic({ session }: { session: SessionId }) {
  const hold = useHeld(Setup, { session }, none),
    api = hold.kind === "ready" ? hold.held.plain : undefined;
  const act = useAction(api);
  const { state: status, run, pending, error } = useReview<Status>();
  const [pick, select] = useState("");
  const backup = status?.choices.find((c) => JSON.stringify(c.ref) === pick);
  function change(op: Action["op"] = "get") {
    if (!api) return;
    let question: string | undefined;
    if (op === "prepare") {
      if (!backup) return;
      question = `Prepare ${status?.primary} with ${backup.label} as reserve? Create one private virtual provider and two empty archived subagent slots for model selection (no tools or tasks). No sign-in or model switch. The pair is fixed for this session.`;
    } else if (op === "enable") {
      question = `Enable automatic fallback for future eligible main chat requests in this session? After an explicit usage limit on ${status?.primary}, send the conversation, memory context and tool results to ${status?.reserve}. That model may continue using your tools and incur charges. Approval persists until paused.`;
    }
    return run(async () => {
      const request = {
        op,
        expected: status?.revision,
        reserve: op === "prepare" ? backup?.ref : undefined,
      };
      const r = await act.overlap((ctx) => api.change(request, ctx));
      if (r.kind !== "done") throw Error();
      select("");
      return r.value;
    }, question);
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
          {modelLine(
            "Primary",
            status.primary ||
              "Choose a standard model with at least 128k context first.",
          )}
          {status.configured ? (
            <>
              {modelLine("Reserve", status.reserve || "Unavailable")}
              {!status.selected && (
                <p>
                  To use this pair, select Pi Fallback • Auto in the main model
                  picker. This changes the session default. Refresh here after
                  switching.
                </p>
              )}
              <button
                disabled={
                  pending ||
                  (!status.enabled &&
                    (!status.selected || !status.primary || !status.reserve))
                }
                onClick={() =>
                  void change(status.enabled ? "disable" : "enable")
                }
              >
                {status.enabled ? "Pause fallback" : "Review & enable"}
              </button>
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
