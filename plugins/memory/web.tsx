import { DecisionPanel } from "./decision-panel.tsx";
import { Citation, CitedText } from "./citation-view.tsx";
import {
  citationLimit,
  citedSearch,
  noteKind,
  noteKinds,
  resolveCitation,
  type NoteKind,
} from "./citations.ts";
import { DreamPanel, pairKey, type Decision } from "./dream-panel.tsx";
import { TelegramDefaults } from "./bot-controls.tsx";
import type { Report } from "./dream.ts";
import { useState, useMemo, useRef } from "react";
import { exportNotes, transferLimit } from "./transfer.ts";
import {
  capacity,
  history,
  manualKey,
  parse,
  stamp,
  stored,
  textLimit,
  type Note,
} from "./core.ts";
import { audit, stale } from "./curate.ts";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  BuildIcon,
  useMe,
  useAction,
  type Result,
  thingPage,
  useThings,
  type ThingViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { Availability, visible, Book, BookView, labels } from "./contract.ts";

export default defineFacet((_, self) => {
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: BuildIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  thingPage(self, Book, {
    title: labels.message("title"),
    icon: BuildIcon,
    views: [
      {
        id: BookView,
        title: labels.message("view"),
        area: "main",
        component: Notes,
        read: ["data", "dream"],
      },
    ],
  });
  self.contribute(Translations, labels.translations);
});

const kindLabels = {
  all: "All notes",
  manual: "Manual",
  auto: "Automatic",
  episode: "Episode",
  procedure: "Procedure",
};
const checkLabels = {
  current: "Current citation · Revision matches this note.",
  invalid: "Invalid citation. Paste the full citation, including the range.",
  "wrong-book":
    "This citation belongs to another notebook. Open that notebook to check it.",
  missing: "The cited note is no longer available in this notebook.",
  stale:
    "Stale citation · This note has changed. Search again before citing it.",
};
type Props = ThingViewProps<typeof Book, ["data", "dream"]>;
function Notes(props: Props) {
  const access = useThings(props.workspace, { kind: Availability });
  return access.kind === "ready" && access.rows.some(visible) ? (
    <Notebook key={props.thing} {...props} />
  ) : null;
}
function Notebook({ held, workspace, thing }: Props) {
  const me = useMe(),
    write = held.can.write,
    action = useAction(write);
  const [q, query] = useState(""),
    [kind, setKind] = useState<NoteKind>("all"),
    [related, setRelated] = useState(true),
    [page, go] = useState(0),
    [status, report] = useState(""),
    [json, setJson] = useState("");
  const [draft, edit] = useState<Pick<
    Note,
    "key" | "text" | "revision"
  > | null>(null);
  const data = useMemo(() => stored(held.data.data), [held.data.data]);
  const notes = useMemo(() => parse(data), [data]);
  const entries = notes.filter((n) => !n.key.startsWith("memory."));
  const settings = notes.filter((n) => n.key.startsWith("memory."));
  const person = me?.kind === "person" ? me.person : undefined;
  const [tab, switchTab] = useState("Notes");
  const check =
    tab === "Notes" && q.trim().startsWith("pm1:")
      ? resolveCitation(data, thing, q.trim())
      : undefined;
  const results =
    tab === "Notes" &&
    (check
      ? check.status === "current"
        ? { total: 1, hits: [{ ...check.hit, match: "citation" }] }
        : { total: 0, hits: [] }
      : citedSearch(notes, thing, q, page, related, kind));
  const decisions = me?.kind === "person" && me.owner && write;
  const tabs = [
    "Notes",
    ...(decisions ? ["Decisions"] : []),
    "Dream",
    ...(person && held.can.review ? ["Telegram"] : []),
    "Settings",
  ];
  const names: Record<string, string> = {
    "memory.auto": "Local capture",
    "memory.ai": "Paid AI review",
    "memory.review": "Weekly review",
    "memory.project": "Project link",
    "memory.telegram": "Individual Telegram link",
  };
  const top = useRef<HTMLDivElement>(null);
  const startEdit = (n: NonNullable<typeof draft>) => {
    if (draft && !confirm("Discard your current note draft?")) return;
    switchTab("Notes");
    top.current?.scrollTo(0, 0);
    edit(n);
  };
  const get = (key: string) => notes.find((n) => n.key === key);
  function outcome(result: Result<string>, fallback = "failed") {
    const message = result.kind === "done" ? result.value : fallback;
    report(message);
    return message;
  }
  const merge =
    write &&
    (async ({ keep, drop, text }: Decision, fallback = "failed") => {
      const result = await action.run((ctx) =>
        write.merge(
          {
            keep: keep.key,
            drop: drop.key,
            keepRevision: keep.revision,
            dropRevision: drop.revision,
            text,
            ...stamp(),
          },
          ctx,
        ),
      );
      return outcome(result, fallback);
    });
  async function save(
    key: string,
    text: string,
    expected: string,
    source = "manual",
  ) {
    if (!write) return;
    const result = await action.run((ctx) =>
      write.change({ key, text, source, expected, ...stamp() }, ctx),
    );
    const s = outcome(result);
    if (!key.startsWith("memory.") && (s === "saved" || s === "deleted")) {
      if (draft?.key === key) edit(null);
      go(0);
    }
  }
  function confirmChange(label: string, question: string, apply: () => void) {
    if (!write) return null;
    return (
      <button
        onClick={() => {
          if (confirm(question)) apply();
        }}
      >
        {label}
      </button>
    );
  }
  function previous(n: Note) {
    const versions = history(data, n.key);
    if (!versions.length) return null;
    return (
      <details>
        <summary>History</summary>
        {versions.map((v) => (
          <p key={v.revision}>
            {v.date.slice(0, 10)} · {v.text}{" "}
            {confirmChange(
              "Restore",
              "Restore this version?",
              () => void save(n.key, v.text, n.revision, v.source),
            )}
          </p>
        ))}
      </details>
    );
  }
  const pairs = useMemo(
      () => (held.data.dream ? [] : audit(data)),
      [data, held.data.dream],
    ),
    aged = held.data.dream ? [] : stale(data);
  const review = held.can.review;
  const control = useAction(review);
  const last: Report | undefined = held.data.dream
    ? JSON.parse(held.data.dream)
    : undefined;
  const run = async (action: "enable" | "disable" | "run") => {
    if (!review) return;
    const result = await control.run((ctx) =>
      review.reviewBook({ action }, ctx),
    );
    outcome(result, "Review unavailable");
  };
  const auto = get("memory.auto");
  const canCurate = person && write && review;
  return (
    <div
      ref={top}
      style={{
        overflow: "auto",
        padding: "1rem",
        overflowWrap: "anywhere",
        maxWidth: 780,
        width: "100%",
        margin: "0 auto",
        boxSizing: "border-box",
      }}
    >
      <style>{`
.pm1 {
  font-size: 14px;
  line-height: 1.5;
  --line: color-mix(in srgb, currentColor 16%, transparent);
  --soft: color-mix(in srgb, currentColor 7%, transparent);
}
.pm1 button,
.pm1 input,
.pm1 select,
.pm1 textarea {
  font: inherit;
  color: inherit;
  background: transparent;
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 7px 10px;
  max-width: 100%;
  box-sizing: border-box;
}
.pm1 input,
.pm1 textarea {
  min-width: 0;
  font-size: 16px;
}
.pm1 button,
.pm1 summary {
  cursor: pointer;
}
.pm1 button:hover,
.pm1 button[aria-pressed="true"] {
  background: var(--soft);
}
.pm1 button:disabled {
  opacity: 0.5;
}
.pm1 details,
.pm1 article {
  border-bottom: 1px solid var(--line);
  padding: 10px 0;
}
.pm1 small {
  opacity: 0.75;
  font-size: 12px;
}
.pm1 p {
  margin: 6px 0;
}
.pm1 button {
  margin: 2px;
}
.pm1 textarea {
  width: 100%;
  margin-top: 8px;
}
.pm1 nav {
  flex-wrap: wrap;
  display: flex;
  margin: 12px 0 18px;
  gap: 2px;
  border-bottom: 1px solid var(--line);
}
.pm1 nav button {
  padding: 9px 2px;
  margin: 0;
  flex: 1;
  font-size: 13px;
  border: 0;
  border-radius: 0;
  min-height: 42px;
}
.pm1 nav button[aria-pressed="true"] {
  font-weight: 600;
  background: transparent;
  border-bottom: 2px solid;
}
.pm1 .line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}
.pm1 .card {
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  margin: 10px 0;
}
.pm1 h2 {
  font-size: 19px;
  margin: 0;
}
.pm1 article details {
  padding: 3px 0;
  border: none;
  font-size: 13px;
}
.pm1 article > details > summary {
  opacity: 0.75;
}
.pm1 h4 {
  margin: 16px 0 6px;
}
.pm1 [role="status"]:not(:empty) {
  margin: 8px 0;
}
`}</style>
      <div className="pm1" lang="en">
        <div className="line">
          <h2>Memory</h2>
          <small>
            {write ? "" : "Read only · "}
            {entries.length} {entries.length === 1 ? "note" : "notes"} · Dream{" "}
            {last ? "on" : "off"}
          </small>
        </div>
        <nav aria-label="Memory sections">
          {tabs.map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => {
                switchTab(name);
                top.current?.scrollTo(0, 0);
                report("");
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        <div role="status">{status}</div>
        {tab === "Decisions" && decisions && (
          <DecisionPanel key={workspace} workspace={workspace} book={thing} />
        )}
        {tab === "Telegram" && person && review && (
          <TelegramDefaults
            workspace={workspace}
            linked={!!get("memory.telegram")}
          />
        )}
        {tab === "Settings" && (
          <>
            <b>This notebook</b>
            <p>
              <small>
                {notes.length} of {capacity} slots used, including settings.
              </small>
            </p>
            {settings.map((n) => (
              <div className="line" key={n.key}>
                <span>
                  {names[n.key] ?? n.key} ·{" "}
                  {n.key === "memory.auto" && n.text !== "on:" + person
                    ? "Other user"
                    : "Configured"}
                </span>{" "}
                {confirmChange(
                  "Remove",
                  `Remove ${names[n.key] ?? n.key} from this notebook?`,
                  () => void save(n.key, "", n.revision),
                )}
              </div>
            ))}
            {person &&
              !auto &&
              confirmChange(
                "Enable local capture",
                "Enable local capture and recall for your messages? Check existing AI and project settings first.",
                () => void save("memory.auto", "on:" + person, "", "web"),
              )}
            <details>
              <summary>Advanced settings</summary>
              {write &&
                person &&
                auto?.text === "on:" + person &&
                !get("memory.review") && (
                  <button
                    onClick={() =>
                      void save("memory.review", "weekly:" + person, "", "web")
                    }
                  >
                    Enable weekly summary
                  </button>
                )}
              <small>Workspace · {String(workspace)}</small>
              {settings.map((n) => (
                <p key={n.key}>
                  {n.key} · {n.text}
                </p>
              ))}{" "}
              <p>
                For optional paid AI, send in session chat after enabling local
                capture: <code>Pi Memory: IA on PROVIDER MODEL</code> ·{" "}
                <code>Pi Memory: IA off</code>
              </p>
            </details>
            <details>
              <summary>Import &amp; export</summary>{" "}
              <p>
                Manual notes only. Current key and text only. Import adds new
                keys only. All readers can see them.
              </p>
              <button
                onClick={() => {
                  const url = URL.createObjectURL(
                    new Blob([exportNotes(notes)], {
                      type: "application/json",
                    }),
                  );
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "pi-memory.json";
                  link.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                Download JSON
              </button>
              {write && (
                <>
                  <textarea
                    rows={4}
                    maxLength={transferLimit}
                    placeholder="Paste JSON"
                    aria-label="Paste JSON"
                    value={json}
                    onChange={(e) => setJson(e.target.value)}
                  />
                  <button
                    disabled={!json}
                    onClick={async () => {
                      if (!confirm("Import all new notes?")) return;
                      const r = await action.run((ctx) =>
                        write.loadNotes({ json }, ctx),
                      );
                      if (outcome(r) === "saved") setJson("");
                    }}
                  >
                    Import
                  </button>
                </>
              )}
            </details>
          </>
        )}
        <div hidden={tab !== "Dream"}>
          {" "}
          <DreamPanel
            data={notes}
            last={last}
            run={person && review ? run : undefined}
            onEdit={canCurate ? startEdit : undefined}
            apply={canCurate ? merge : undefined}
          />
          {!last && (
            <details>
              <summary>
                Basic review · {pairs.length} pairs · {aged.length} ≥ 90d
              </summary>
              {pairs.slice(0, 20).map((p) => {
                const a = get(p.keep)!,
                  b = get(p.drop)!;
                return (
                  <details key={pairKey(a, b)}>
                    <summary>
                      {a.key} ↔ {b.key} · {p.reason}
                    </summary>
                    {[a, b].map((n) => (
                      <p key={n.key}>
                        <b>{n.key}</b> · {n.text}
                      </p>
                    ))}
                    {merge &&
                      a.text === b.text &&
                      confirmChange(
                        `Keep ${a.key} only`,
                        `Keep ${a.key} and permanently remove ${b.key} and its history? The kept text will be: ${a.text}`,
                        () =>
                          void merge(
                            { keep: a, drop: b, text: a.text },
                            "Merge failed",
                          ),
                      )}
                  </details>
                );
              })}
              {aged.map((a) => (
                <p key={a.key}>
                  {a.key} · {a.days}d
                </p>
              ))}
            </details>
          )}
        </div>
        {results && (
          <>
            {" "}
            <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
              <input
                type="search"
                style={{ flex: 1, minWidth: 0 }}
                value={q}
                placeholder="Search notes or paste a citation"
                aria-label="Search notes or paste a citation"
                maxLength={citationLimit}
                onChange={(e) => {
                  query(e.target.value);
                  go(0);
                }}
              />
              {write && (
                <button
                  onClick={() => startEdit({ key: "", revision: "", text: "" })}
                >
                  + New
                </button>
              )}
            </div>
            {check ? (
              <div className="line">
                <p role="status">{checkLabels[check.status]}</p>
                <button
                  onClick={() => {
                    query("");
                    go(0);
                  }}
                >
                  Back to notes
                </button>
              </div>
            ) : (
              <div className="line" style={{ marginTop: 8 }}>
                <select
                  aria-label="Note type"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as NoteKind);
                    go(0);
                  }}
                >
                  {noteKinds.map((k) => (
                    <option key={k} value={k}>
                      {kindLabels[k]}
                    </option>
                  ))}
                </select>
                <button
                  aria-pressed={related}
                  onClick={() => {
                    setRelated(!related);
                    go(0);
                  }}
                >
                  Related: {related ? "on" : "off"}
                </button>
                <small role="status">{results.total} in this notebook</small>
              </div>
            )}
            {write && draft && (
              <section>
                <input
                  value={draft.key}
                  placeholder="Note key"
                  aria-label="Note key"
                  maxLength={64}
                  disabled={!!draft.revision}
                  onChange={(e) => edit({ ...draft, key: e.target.value })}
                />
                <textarea
                  rows={3}
                  maxLength={textLimit}
                  aria-label="Note text"
                  value={draft.text}
                  onChange={(e) => edit({ ...draft, text: e.target.value })}
                />
                <small>
                  All readers can see the previous five versions. No secrets.
                </small>
                <br />
                <button
                  disabled={
                    !draft.text.trim() || !manualKey(draft.key) || !draft.key
                  }
                  onClick={() =>
                    void save(draft.key, draft.text, draft.revision)
                  }
                >
                  Save
                </button>
                <button onClick={() => edit(null)}>Cancel</button>
              </section>
            )}
            {!check && !results.total && (
              <p>{entries.length ? "No matches." : "No notes yet."}</p>
            )}
            {results.hits.map((hit) => {
              const n = get(hit.key)!;
              return (
                <article key={n.key}>
                  <div className="line">
                    <b>{n.key}</b>
                    {write && manualKey(n.key) && (
                      <button onClick={() => startEdit(n)}>Edit</button>
                    )}
                  </div>
                  <CitedText hit={hit} />
                  <small>
                    {n.date.slice(0, 10)} · {kindLabels[noteKind(n.key)!]}
                    {hit.match === "related" && " · Related match"}
                    {hit.match === "metadata" && " · Matched by key or source"}
                  </small>
                  <Citation key={hit.citation} hit={hit} />
                  <details>
                    <summary>Details</summary>
                    <small>Source · {n.source}</small>{" "}
                    {confirmChange(
                      "Delete",
                      "Delete note and history permanently?",
                      () => void save(n.key, "", n.revision),
                    )}
                    {previous(n)}
                  </details>{" "}
                </article>
              );
            })}
            {!check &&
              page > 0 &&
              !results.hits.length &&
              results.total > 0 && (
                <button onClick={() => go(0)}>Back to first page</button>
              )}
            {results.total > 10 && results.hits.length > 0 && (
              <div>
                <button disabled={!page} onClick={() => go(page - 10)}>
                  ←
                </button>{" "}
                {page + 1}–{Math.min(page + 10, results.total)} /{" "}
                {results.total}{" "}
                <button
                  disabled={page + 10 >= results.total}
                  onClick={() => go(page + 10)}
                >
                  →
                </button>
              </div>
            )}
          </>
        )}{" "}
      </div>
    </div>
  );
}
