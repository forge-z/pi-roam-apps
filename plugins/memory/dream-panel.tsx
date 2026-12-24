import { useState, useMemo } from "react";
import { parse, type Note } from "./core.ts";
import { audit, stale, suggestion } from "./curate.ts";
import type { Report } from "./dream.ts";
export type Decision = { keep: Note; drop: Note; text: string };

type Apply = (decision: Decision) => Promise<string>;
function Pair({
  a,
  b,
  reason,

  apply,
}: {
  a: Note;
  b: Note;
  reason: string;

  apply?: Apply;
}) {
  const [reverse, swap] = useState(false),
    [text, set] = useState(() => suggestion(a.text, b.text, reason)),
    [busy, lock] = useState(false),
    [status, say] = useState("");
  const [keep, drop] = reverse ? [b, a] : [a, b];
  const final = text.trim();
  const label =
    reason === "possible conflict"
      ? "Possible conflict"
      : reason === "duplicate"
        ? "Duplicate wording"
        : reason.startsWith("related concepts")
          ? "Related topics"
          : "Similar wording";
  async function submit() {
    if (!apply || busy || !final || final.length > 500 || /[\r\n]/.test(final))
      return;
    if (
      !confirm(
        `Keep ${keep.key} with this exact text and permanently delete ${drop.key} and its history?` +
          `\n\n${final}`,
      )
    )
      return;
    lock(true);
    try {
      const s = await apply({ keep, drop, text: final });
      say(s === "conflict" ? "Notes changed. Review again." : s);
    } catch {
      say("Could not save");
    } finally {
      lock(false);
    }
  }
  return (
    <details>
      <summary>
        {label} · {a.key} ↔ {b.key}
      </summary>
      {[a, b].map((n) => (
        <p key={n.key}>
          <b>{n.key}</b> <small>{n.date.slice(0, 10)}</small>
          <br />
          {n.text}
        </p>
      ))}
      {apply && (
        <fieldset
          disabled={busy}
          style={{ minWidth: 0, border: 0, padding: 0 }}
        >
          {reason === "possible conflict" && (
            <p>Verify the facts first. No version is selected as correct.</p>
          )}
          <p>
            Keep key: <b>{keep.key}</b>{" "}
            <button onClick={() => swap(!reverse)}>Swap keys</button>
          </p>
          <label>
            Final text
            <textarea
              rows={3}
              maxLength={500}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <small>
            {text.length}/500 · A merge permanently removes this key and its
            history: {drop.key}
          </small>
          <br />
          <button
            disabled={!final || /[\r\n]/.test(final)}
            onClick={() => void submit()}
          >
            Review merge…
          </button>{" "}
          <span role="status">{status}</span>
        </fieldset>
      )}
    </details>
  );
}
export function DreamPanel({
  last,
  data,

  run,
  apply,
  onEdit,
}: {
  last?: Report;
  data: string;

  run?: (action: "enable" | "disable" | "run") => Promise<void>;
  apply?: Apply;
  onEdit?: (note: Note) => void;
}) {
  const [filter, select] = useState("all"),
    [offset, go] = useState(0);
  const live = useMemo(() => {
    if (!last) return;
    const notes = new Map(parse(data).map((n) => [n.key, n]));
    return { notes, pairs: audit(data, true), old: stale(data) };
  }, [last?.at, data]);
  const pairs =
    live?.pairs.filter(
      (p) =>
        filter === "all" ||
        (filter === "conflict" && p.reason === "possible conflict") ||
        (filter === "duplicate" && p.reason === "duplicate") ||
        (filter === "similar" && p.reason.startsWith("related")),
    ) ?? [];
  const limit = 8,
    start = Math.min(
      offset,
      Math.max(0, Math.floor((pairs.length - 1) / limit) * limit),
    );
  return (
    <section>
      <div className="line">
        <b>Notebook review · {last ? "On" : "Off"}</b>
        {run &&
          (last ? (
            <button onClick={() => void run("run")}>Review now</button>
          ) : (
            <button onClick={() => void run("enable")}>
              Enable &amp; review
            </button>
          ))}
      </div>
      <p>Manual notes only. No chat history, bot memory or automatic edits.</p>
      {last && (
        <small>
          Last review: {new Date(last.at).toLocaleString("en-GB")} ·{" "}
          {last.notes} {last.notes === 1 ? "note" : "notes"}
        </small>
      )}
      {live && (
        <>
          <div className="card">
            <b>
              {live.pairs.length === 0
                ? "No pairs to review"
                : live.pairs.length === 1
                  ? "1 pair to review"
                  : live.pairs.length + " pairs to review"}
            </b>
            {!!live.pairs.length && (
              <p>
                <small>
                  Check both notes before merging. Drafts are temporary.
                </small>
              </p>
            )}
            {!!live.pairs.length && (
              <>
                <div className="line">
                  <label>
                    Show{" "}
                    <select
                      value={filter}
                      onChange={(e) => {
                        select(e.target.value);
                        go(0);
                      }}
                      style={{ font: "inherit", padding: 5 }}
                    >
                      <option value="all">All pairs</option>
                      <option value="conflict">Conflicts</option>
                      <option value="duplicate">Duplicates</option>
                      <option value="similar">Related</option>
                    </select>
                  </label>{" "}
                  <small>
                    {pairs.length
                      ? `${start + 1}–${Math.min(start + limit, pairs.length)} / ${pairs.length}`
                      : "No pairs to review."}
                  </small>
                </div>{" "}
                {pairs.slice(start, start + limit).map((p) => {
                  const a = live.notes.get(p.keep)!,
                    b = live.notes.get(p.drop)!;
                  return (
                    <Pair
                      key={JSON.stringify([
                        a.key,
                        a.revision,
                        b.key,
                        b.revision,
                      ])}
                      a={a}
                      b={b}
                      reason={p.reason}
                      apply={apply}
                    />
                  );
                })}
                {pairs.length > limit && (
                  <>
                    <button disabled={!start} onClick={() => go(start - limit)}>
                      Previous
                    </button>
                    <button
                      disabled={start + limit >= pairs.length}
                      onClick={() => go(start + limit)}
                    >
                      Next
                    </button>
                  </>
                )}
              </>
            )}
          </div>{" "}
          {!!live.old.length && (
            <details>
              <summary>90+ days since update · {live.old.length}</summary>
              <p>Age does not imply an error.</p>
              {live.old.map((o) => {
                const n = live.notes.get(o.key)!;
                return (
                  <article key={o.key}>
                    <b>{o.key}</b> · {o.days}d<p>{n.text}</p>
                    {onEdit && (
                      <button onClick={() => onEdit(n)}>Edit note</button>
                    )}
                  </article>
                );
              })}
            </details>
          )}
        </>
      )}
      <details>
        <summary>Review settings</summary>
        <p>
          Local checks at 03:00 São Paulo time with Pi Scheduler. No model
          calls.
        </p>
        {last && (
          <p>
            Last report: {last.conflicts} possible conflicts, {last.duplicates}{" "}
            duplicate pairs, {last.similar} related pairs, {last.aged} notes
            aged 90+ days.
          </p>
        )}
        {last && run && (
          <button
            onClick={() => {
              if (
                confirm(
                  "Turn off Dream for this notebook and clear its report? Notes will stay.",
                )
              )
                void run("disable");
            }}
          >
            Turn off &amp; clear report
          </button>
        )}
      </details>
    </section>
  );
}
