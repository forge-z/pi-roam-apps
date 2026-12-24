import { DreamPanel } from "./dream-panel.tsx";
import { TelegramDefaults } from "./bot-controls.tsx";
import type { Report } from "./dream.ts";
import { useState, useMemo } from "react";
import { useMe, useAction } from "@earendil-works/pi-roam/v1/web";
import { exportNotes } from "./transfer.ts";
import { history, manualKey, recall, type Note } from "./core.ts";
import { audit, stale } from "./curate.ts";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
  BuildIcon,
  thingPage,
  type ThingViewProps,
  useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { Book, BookView, labels } from "./contract.ts";
import { parse } from "./core.ts";

export default defineFacet((_, self) => {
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
  return <Notebook key={props.thing} {...props} />;
}
function Notebook({ held, workspace }: Props) {
  const { t } = useMessages(labels),
    me = useMe(),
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
    results = recall(data, q, page, true),
    settings = notes.filter((n) => n.key.startsWith("memory."));
  const person = me?.kind === "person" ? me.person : undefined;
  const pt = navigator.language.startsWith("pt"),
    l = (en: string, br: string) => (pt ? br : en);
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
    if (s === "saved" || s === "deleted") {
      edit(null);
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
      <style>{`.pm1 button,.pm1 input,.pm1 textarea{font:inherit;color:inherit;background:transparent;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:7px;padding:6px 10px;max-width:100%;box-sizing:border-box}.pm1 button,.pm1 summary{cursor:pointer}.pm1 button:hover{background:color-mix(in srgb,currentColor 10%,transparent)}.pm1 button:disabled{opacity:.45}.pm1 details,.pm1 article{border-bottom:1px solid color-mix(in srgb,currentColor 15%,transparent);padding:12px 0}.pm1 small{opacity:.75}.pm1 p{margin:8px 0}.pm1 button{margin:3px}.pm1 textarea{width:100%}`}</style>
      <div className="pm1">
        <small>
          PI MEMORY · 1.5 · {notes.length}/100 ·{" "}
          {write ? l("Editor", "Editor") : l("Read only", "Somente leitura")}
        </small>
        <h2>{l("Notebook", "Caderno")}</h2>
        {person && review && <TelegramDefaults workspace={workspace} pt={pt} />}
        <details>
          <summary>{l("Scope and settings", "Escopo e configurações")}</summary>
          <p>Workspace · {String(workspace)}</p>
          {settings.map((n) => (
            <p key={n.key}>
              {n.key} · {n.text}{" "}
              {write && (
                <button
                  onClick={() => {
                    if (
                      confirm(
                        l("Remove this setting?", "Remover configuração?"),
                      )
                    )
                      void save(n.key, "", n.revision);
                  }}
                >
                  {l("Remove", "Remover")}
                </button>
              )}
            </p>
          ))}
          {write && person && !auto && (
            <button
              onClick={() => {
                if (
                  confirm(
                    l(
                      "Enable local capture and recall for your messages? Check existing AI and project settings first.",
                      "Ativar captura e consulta locais? Confira antes as configurações de IA e projeto.",
                    ),
                  )
                )
                  void save("memory.auto", "on:" + person, "", "web");
              }}
            >
              {l("Enable local capture", "Ativar captura local")}
            </button>
          )}
          {write &&
            person &&
            auto?.text === "on:" + person &&
            !get("memory.review") && (
              <button
                onClick={() =>
                  void save("memory.review", "weekly:" + person, "", "web")
                }
              >
                {l("Enable weekly review", "Ativar revisão semanal")}
              </button>
            )}
          <p>
            {l(
              "For optional paid AI, send in session chat after enabling local capture:",
              "Para IA opcional paga, envie no chat da sessão após ativar a captura local:",
            )}{" "}
            <code>Pi Memory: IA on PROVIDER MODEL</code> ·{" "}
            <code>Pi Memory: IA off</code>
          </p>
        </details>
        <DreamPanel
          data={data}
          last={last}
          l={l}
          run={person && review ? run : undefined}
          onEdit={person && write && review ? edit : undefined}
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
              {l("Review", "Revisão")} · {pairs.length} {l("pairs", "pares")} ·{" "}
              {aged.length} ≥ 90d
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
        <details>
          <summary>
            JSON · {l("manual notes only", "somente notas manuais")}
          </summary>
          <p>
            {l(
              "Current key and text only. Import adds new keys only. All readers can see them.",
              "Somente chave e texto atuais. Importa apenas chaves novas, visíveis a todos os leitores.",
            )}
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
            {l("Download JSON", "Baixar JSON")}
          </button>
          {write && (
            <>
              <textarea
                rows={4}
                maxLength={100000}
                placeholder={l("Paste JSON", "Cole o JSON")}
                value={json}
                onChange={(e) => setJson(e.target.value)}
              />
              <button
                disabled={!json}
                onClick={async () => {
                  if (
                    !confirm(
                      l(
                        "Import all new notes?",
                        "Importar todas as notas novas?",
                      ),
                    )
                  )
                    return;
                  const r = await action.run((ctx) =>
                    write.loadNotes({ json }, ctx),
                  );
                  report(r.kind === "done" ? r.value : "failed");
                  if (r.kind === "done" && r.value === "saved") setJson("");
                }}
              >
                {l("Import", "Importar")}
              </button>
            </>
          )}
        </details>
        <div role="status">{status}</div>
        <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
          <input
            type="search"
            style={{ flex: 1, minWidth: 0 }}
            value={q}
            placeholder={l("Search notes", "Buscar notas")}
            onChange={(e) => {
              query(e.target.value);
              go(0);
            }}
          />
          {write && (
            <button onClick={() => edit({ key: "", revision: "", text: "" })}>
              + {l("New", "Nova")}
            </button>
          )}
        </div>
        {write && draft && (
          <section>
            <input
              value={draft.key}
              placeholder={l("key", "chave")}
              maxLength={64}
              disabled={!!draft.revision}
              onChange={(e) => edit({ ...draft, key: e.target.value })}
            />
            <textarea
              rows={3}
              maxLength={500}
              value={draft.text}
              onChange={(e) => edit({ ...draft, text: e.target.value })}
            />
            <small>
              {l(
                "All readers can see the previous five versions. No secrets.",
                "Todos os leitores podem ver as cinco versões anteriores. Não inclua segredos.",
              )}
            </small>
            <br />
            <button
              disabled={
                !draft.text.trim() || !manualKey(draft.key) || !draft.key
              }
              onClick={() => void save(draft.key, draft.text, draft.revision)}
            >
              {l("Save", "Salvar")}
            </button>
            <button onClick={() => edit(null)}>
              {l("Cancel", "Cancelar")}
            </button>
          </section>
        )}
        {!results.total && <p>{t("empty")}</p>}
        {results.notes.map((n) => (
          <article key={n.key}>
            <b>{n.key}</b>
            <p>{n.text}</p>
            <small>
              {n.source} · {n.date.slice(0, 10)}
            </small>
            <br />
            {write && manualKey(n.key) && (
              <button onClick={() => edit(n)}>{l("Edit", "Editar")}</button>
            )}
            {write && (
              <button
                onClick={() => {
                  if (
                    confirm(
                      l(
                        "Delete note and history permanently?",
                        "Apagar nota e histórico definitivamente?",
                      ),
                    )
                  )
                    void save(n.key, "", n.revision);
                }}
              >
                {l("Delete", "Excluir")}
              </button>
            )}
            {history(data, n.key).length > 0 && (
              <details>
                <summary>{l("History", "Histórico")}</summary>
                {history(data, n.key).map((v) => (
                  <p key={v.revision}>
                    {v.date.slice(0, 10)} · {v.text}{" "}
                    {write && (
                      <button
                        onClick={() => {
                          if (
                            confirm(
                              l(
                                "Restore this version?",
                                "Restaurar esta versão?",
                              ),
                            )
                          )
                            void save(n.key, v.text, n.revision, v.source);
                        }}
                      >
                        {l("Restore", "Restaurar")}
                      </button>
                    )}
                  </p>
                ))}
              </details>
            )}
          </article>
        ))}
        {results.total > 10 && (
          <div>
            <button disabled={!page} onClick={() => go(page - 10)}>
              ←
            </button>{" "}
            {page + 1}–{Math.min(page + 10, results.total)} / {results.total}{" "}
            <button
              disabled={page + 10 >= results.total}
              onClick={() => go(page + 10)}
            >
              →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
