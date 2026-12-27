import { DecisionPanel } from "./decision-panel.tsx";
import { DreamPanel } from "./dream-panel.tsx";
import { TelegramDefaults } from "./bot-controls.tsx";
import type { Report } from "./dream.ts";
import { useState, useMemo, useRef } from "react";
import { useMe, useAction } from "@earendil-works/pi-roam/v1/web";
import { exportNotes, transferLimit } from "./transfer.ts";
import { history, manualKey, recall, type Note } from "./core.ts";
import { audit, stale } from "./curate.ts";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  BuildIcon,
  thingPage,
  useThings,
  type ThingViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { Availability, visible, Book, BookView, labels } from "./contract.ts";
import { parse } from "./core.ts";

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
    [page, go] = useState(0),
    [status, report] = useState(""),
    [json, setJson] = useState("");
  const [draft, edit] = useState<Pick<
    Note,
    "key" | "text" | "revision"
  > | null>(null);
  const data = held.data.data,
    notes = parse(data),
    visible = notes.filter((n) => !n.key.startsWith("memory.")),
    results = recall(JSON.stringify(visible), q, page, true),
    settings = notes.filter((n) => n.key.startsWith("memory."));
  const person = me?.kind === "person" ? me.person : undefined;
  const [tab, switchTab] = useState("Notes");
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
  async function save(
    key: string,
    text: string,
    expected: string,
    source = "manual",
  ) {
    if (!write) return;
    const result = await action.run((ctx) =>
      write.change(
        {
          key,
          text,
          source,
          expected,
          date: new Date().toISOString(),
          revision: crypto.randomUUID(),
        },
        ctx,
      ),
    );
    const s = result.kind === "done" ? result.value : "failed";
    report(s);
    if (!key.startsWith("memory.") && (s === "saved" || s === "deleted")) {
      if (draft?.key === key) edit(null);
      go(0);
    }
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
    report(result.kind === "done" ? result.value : "Review unavailable");
  };
  const auto = get("memory.auto");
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
            {visible.length} {visible.length === 1 ? "note" : "notes"} · Dream{" "}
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
                {notes.length} of 100 slots used, including settings.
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
                {write && (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          "Remove " +
                            (names[n.key] ?? n.key) +
                            " from this notebook?",
                        )
                      )
                        void save(n.key, "", n.revision);
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {write && person && !auto && (
              <button
                onClick={() => {
                  if (
                    confirm(
                      "Enable local capture and recall for your messages? Check existing AI and project settings first.",
                    )
                  )
                    void save("memory.auto", "on:" + person, "", "web");
                }}
              >
                Enable local capture
              </button>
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
                    new Blob([exportNotes(data)], { type: "application/json" }),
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
                      report(r.kind === "done" ? r.value : "failed");
                      if (r.kind === "done" && r.value === "saved") setJson("");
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
            data={data}
            last={last}
            run={person && review ? run : undefined}
            onEdit={person && write && review ? startEdit : undefined}
            apply={
              person && write && review
                ? async ({ keep, drop, text }) => {
                    const r = await action.run((ctx) =>
                      write.merge(
                        {
                          keep: keep.key,
                          drop: drop.key,
                          keepRevision: keep.revision,
                          dropRevision: drop.revision,
                          text,
                          revision: crypto.randomUUID(),
                          date: new Date().toISOString(),
                        },
                        ctx,
                      ),
                    );
                    const s = r.kind === "done" ? r.value : "failed";
                    report(s);
                    return s;
                  }
                : undefined
            }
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
                  <details
                    key={JSON.stringify([a.key, a.revision, b.key, b.revision])}
                  >
                    <summary>
                      {a.key} ↔ {b.key} · {p.reason}
                    </summary>
                    <p>
                      <b>{a.key}</b> · {a.text}
                    </p>
                    <p>
                      <b>{b.key}</b> · {b.text}
                    </p>
                    {write && a.text === b.text && (
                      <button
                        onClick={async () => {
                          if (
                            !confirm(
                              "Keep " +
                                a.key +
                                " and permanently remove " +
                                b.key +
                                " and its history? The kept text will be: " +
                                a.text,
                            )
                          )
                            return;
                          const result = await action.run((ctx) =>
                            write.merge(
                              {
                                keep: a.key,
                                drop: b.key,
                                keepRevision: a.revision,
                                dropRevision: b.revision,
                                text: a.text,
                                revision: crypto.randomUUID(),
                                date: new Date().toISOString(),
                              },
                              ctx,
                            ),
                          );
                          report(
                            result.kind === "done"
                              ? result.value
                              : "Merge failed",
                          );
                        }}
                      >
                        Keep {a.key} only
                      </button>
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
        {tab === "Notes" && (
          <>
            {" "}
            <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
              <input
                type="search"
                style={{ flex: 1, minWidth: 0 }}
                value={q}
                placeholder="Search notes"
                aria-label="Search notes"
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
                  maxLength={500}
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
            {!results.total && <p>{q ? "No matches." : "No notes yet."}</p>}{" "}
            {results.notes.map((n) => (
              <article key={n.key}>
                <div className="line">
                  <b>{n.key}</b>
                  {write && manualKey(n.key) && (
                    <button onClick={() => startEdit(n)}>Edit</button>
                  )}
                </div>
                <p>{n.text}</p>
                <small>
                  {n.date.slice(0, 10)} ·{" "}
                  {manualKey(n.key) ? "Manual" : "Saved"}
                </small>{" "}
                <details>
                  <summary>Details</summary>
                  <small>Source · {n.source}</small>{" "}
                  {write && (
                    <button
                      onClick={() => {
                        if (confirm("Delete note and history permanently?"))
                          void save(n.key, "", n.revision);
                      }}
                    >
                      Delete
                    </button>
                  )}
                  {history(data, n.key).length > 0 && (
                    <details>
                      <summary>History</summary>
                      {history(data, n.key).map((v) => (
                        <p key={v.revision}>
                          {v.date.slice(0, 10)} · {v.text}{" "}
                          {write && (
                            <button
                              onClick={() => {
                                if (confirm("Restore this version?"))
                                  void save(
                                    n.key,
                                    v.text,
                                    n.revision,
                                    v.source,
                                  );
                              }}
                            >
                              Restore
                            </button>
                          )}
                        </p>
                      ))}
                    </details>
                  )}
                </details>{" "}
              </article>
            ))}
            {results.total > 10 && (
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
