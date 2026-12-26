import { useState, useEffect } from "react";
import type { IdOf, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useAction } from "@earendil-works/pi-roam/v1/web";
import type { Book } from "./contract.ts";
import {
  DecisionControls,
  capacity,
  limits,
  valid,
  type Draft,
  type Ledger,
  type Change,
  type Version,
} from "./decisions.ts";

const blank: Draft = {
  key: "",
  decision: "",
  rationale: "",
  rejected: "",
  source: "",
  archived: false,
};
const labels = {
  decision: "Decision",
  rationale: "Rationale",
  rejected: "Rejected alternatives",
  source: "Evidence / source",
};
const fields = Object.keys(labels) as (keyof typeof labels)[];
function Summary({ draft, date }: { draft: Draft; date?: string }) {
  return (
    <>
      <b>
        {draft.key} · {draft.archived ? "Archived" : "Active"}
      </b>
      {date && (
        <p>
          <small>Owner · {new Date(date).toLocaleString()}</small>
        </p>
      )}
      {fields.map((k) => (
        <p key={k}>
          <small>{labels[k]} · </small>
          {draft[k]}
        </p>
      ))}
    </>
  );
}
const none = [] as const;
export function DecisionPanel({
  workspace,
  book,
}: {
  workspace: WorkspaceId;
  book: IdOf<typeof Book>;
}) {
  const hold = useHeld(
    DecisionControls,
    { session: workspace as SessionId, book },
    none,
  );
  const api = hold.kind === "ready" ? hold.held.plain : undefined;
  const action = useAction(api);
  const [ledger, set] = useState<Ledger>();
  const [busy, lock] = useState(false);
  const [status, report] = useState("");
  const [query, search] = useState("");
  const [draft, edit] = useState<Draft>();
  const [unsaved, keep] = useState<Draft>();
  const [creating, create] = useState(false);
  const [preview, review] = useState(false);
  useEffect(() => {
    if (api) void run({ action: "get" });
  }, [!!api]);
  async function run(input: Change) {
    if (!api || busy) return;
    lock(true);
    try {
      const result = await action.run((ctx) => api.change(input, ctx));
      if (result.kind !== "done") throw Error();
      const response: { ledger: Ledger; status: string } = JSON.parse(
        result.value,
      );
      set(response.ledger);
      keep(response.status === "conflict" ? input.draft : undefined);
      report(
        response.status === "conflict"
          ? "Changed elsewhere. Nothing saved. Compare with the latest version below before trying again."
          : response.status,
      );
      edit(undefined);
      review(false);
      search("");
    } catch {
      keep(undefined);
      set(undefined);
      edit(undefined);
      report(
        "Unavailable. Check that this notebook belongs to this private session, then refresh before retrying.",
      );
    } finally {
      lock(false);
    }
  }
  function start(version?: Version) {
    create(!version);
    edit(version?.draft ?? blank);
    review(false);
    report("");
  }
  if (!api) return <p>Private owner access required.</p>;
  const matches = ledger?.records.filter(({ draft: d }) =>
    [d.key, ...fields.map((k) => d[k])]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  const duplicate =
    creating && ledger?.records.some((r) => r.draft.key === draft?.key);
  return (
    <section>
      <div className="line">
        <b>Private decisions</b>
        {!draft && (
          <button disabled={busy} onClick={() => void run({ action: "get" })}>
            Refresh
          </button>
        )}
      </div>
      <p>
        Owner only · Local session notebook. Sources are not verified. No
        automatic capture or rules. Leaving this tab discards drafts.
      </p>
      <p role="status">{busy ? "Working…" : status}</p>
      {unsaved && (
        <details>
          <summary>Unsaved draft · for comparison only</summary>
          <Summary draft={unsaved} />
          <button disabled={busy} onClick={() => keep(undefined)}>
            Dismiss
          </button>
        </details>
      )}
      {ledger &&
        (draft ? (
          <div className="card">
            {preview ? (
              <>
                <Summary draft={draft} />
                <p>
                  Save this exact record? Up to three previous versions stay
                  here. Only active records can be recalled.
                </p>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run({
                      action: "save",
                      draft,
                      expected: ledger.revision,
                    })
                  }
                >
                  Confirm save
                </button>
                <button disabled={busy} onClick={() => review(false)}>
                  Back
                </button>
              </>
            ) : (
              <>
                <label>
                  Key{" "}
                  <input
                    disabled={!creating}
                    maxLength={36}
                    value={draft.key}
                    placeholder="storage"
                    onChange={(e) => edit({ ...draft, key: e.target.value })}
                  />
                </label>
                <p>
                  <small>
                    Lowercase letters and digits, then also - or _. No secrets.
                    One line per field. Use “None” if no alternatives were
                    rejected.
                  </small>
                </p>
                {fields.map((k) => (
                  <label key={k}>
                    {labels[k]}{" "}
                    <small>
                      {draft[k].length}/{limits[k]}
                    </small>
                    <textarea
                      rows={2}
                      maxLength={limits[k]}
                      value={draft[k]}
                      onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                    />
                  </label>
                ))}
                <p>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.archived}
                      onChange={(e) =>
                        edit({ ...draft, archived: e.target.checked })
                      }
                    />{" "}
                    Archive · exclude from chat recall
                  </label>
                </p>
                {duplicate ? (
                  <p>Key already in use.</p>
                ) : (
                  !valid(draft) && (
                    <p>
                      <small>
                        Complete all fields. Check key, spaces and sensitive
                        text.
                      </small>
                    </p>
                  )
                )}
                <button
                  disabled={!!duplicate || !valid(draft)}
                  onClick={() => review(true)}
                >
                  Review…
                </button>
              </>
            )}
            <button disabled={busy} onClick={() => edit(undefined)}>
              Cancel
            </button>
          </div>
        ) : (
          <>
            <div className="line">
              <small>
                {ledger.records.length}/{capacity} records
              </small>
              <button
                disabled={busy || ledger.records.length >= capacity}
                onClick={() => start()}
              >
                New decision
              </button>
            </div>
            <p>
              With local capture on in this book alone, send{" "}
              <code>Pi Memory: decision KEY</code> in the private main chat to
              include one record in a model request. The reply may quote it.
            </p>
            <input
              aria-label="Search decisions"
              placeholder="Search decisions"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {!matches?.length && <p>No decisions found.</p>}
            {matches?.map((record) => (
              <article key={record.revision}>
                <Summary {...record} />
                <button disabled={busy} onClick={() => start(record)}>
                  Edit
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        `Permanently erase ${record.draft.key} and its history? This cannot be undone.`,
                      )
                    )
                      void run({
                        action: "erase",
                        key: record.draft.key,
                        expected: ledger.revision,
                      });
                  }}
                >
                  Erase…
                </button>
                {!!record.history.length && (
                  <details>
                    <summary>History · {record.history.length}</summary>
                    {record.history.map((version) => (
                      <div className="card" key={version.revision}>
                        <Summary {...version} />
                        <button disabled={busy} onClick={() => start(version)}>
                          Restore as draft
                        </button>
                      </div>
                    ))}
                  </details>
                )}
              </article>
            ))}
          </>
        ))}
    </section>
  );
}
