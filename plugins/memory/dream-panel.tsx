import { useState, useMemo } from "react";
import { parse, type Note } from "./core.ts";
import { audit, stale, suggestion } from "./curate.ts";
import type { Report } from "./dream.ts";
export type Decision = { keep: Note; drop: Note; text: string };
type Language = (en: string, br: string) => string;
type Apply = (decision: Decision) => Promise<string>;
function Pair({
  a,
  b,
  reason,
  l,
  apply,
}: {
  a: Note;
  b: Note;
  reason: string;
  l: Language;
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
      ? l("Possible conflict", "Possível conflito")
      : reason === "duplicate"
        ? l("Duplicate wording", "Texto repetido")
        : reason.startsWith("related concepts")
          ? l("Related topics", "Temas em comum")
          : l("Similar wording", "Textos parecidos");
  async function submit() {
    if (!apply || busy || !final || final.length > 500 || /[\r\n]/.test(final))
      return;
    if (
      !confirm(
        l(
          `Keep ${keep.key} with this exact text and permanently delete ${drop.key} and its history?`,
          `Manter ${keep.key} com este texto e apagar definitivamente ${drop.key} e seu histórico?`,
        ) + `\n\n${final}`,
      )
    )
      return;
    lock(true);
    try {
      const s = await apply({ keep, drop, text: final });
      say(
        s === "conflict"
          ? l(
              "Notes changed. Review again.",
              "As notas mudaram. Revise novamente.",
            )
          : s,
      );
    } catch {
      say(l("Could not save", "Não foi possível salvar"));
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
            <p>
              {l(
                "Verify the facts first. No version is selected as correct.",
                "Confira os fatos. Nenhuma versão foi escolhida como correta.",
              )}
            </p>
          )}
          <p>
            {l("Keep key", "Manter chave")}: <b>{keep.key}</b>{" "}
            <button onClick={() => swap(!reverse)}>
              {l("Swap keys", "Trocar chaves")}
            </button>
          </p>
          <label>
            {l("Final text", "Texto final")}
            <textarea
              rows={3}
              maxLength={500}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <small>
            {text.length}/500 ·{" "}
            {l(
              "A merge permanently removes this key and its history",
              "A união apaga esta chave e seu histórico",
            )}
            : {drop.key}
          </small>
          <br />
          <button
            disabled={!final || /[\r\n]/.test(final)}
            onClick={() => void submit()}
          >
            {l("Review merge…", "Revisar união…")}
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
  l,
  run,
  apply,
  onEdit,
}: {
  last?: Report;
  data: string;
  l: Language;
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
    <details>
      <summary>
        Dream · {last ? l("On", "Ativo") : l("Off", "Desativado")}
      </summary>
      <p>
        {l(
          "Manual notes only. Local checks at 03:00 São Paulo with Pi Scheduler. No model, chat access or automatic edits.",
          "Só notas manuais. Revisão local às 03:00 de Brasília com o Pi Scheduler. Sem modelo, leitura de conversas ou alterações automáticas.",
        )}
      </p>
      {last && (
        <>
          <small>
            {l("Last review", "Última revisão")} ·{" "}
            {new Date(last.at).toLocaleString()}
          </small>
          <p>
            {last.notes} {l("notes", "notas")} · {last.conflicts}{" "}
            {l("possible conflicts", "possíveis conflitos")} · {last.duplicates}{" "}
            {l("duplicate pairs", "pares repetidos")} · {last.similar}{" "}
            {l("related pairs", "pares relacionados")} · {last.aged} ≥ 90d
          </p>
        </>
      )}
      {run &&
        (last ? (
          <>
            <button onClick={() => void run("run")}>
              {l("Review now", "Revisar agora")}
            </button>
            <button onClick={() => void run("disable")}>
              {l("Turn off & clear report", "Desativar e apagar relatório")}
            </button>
          </>
        ) : (
          <button onClick={() => void run("enable")}>
            {l("Enable & review", "Ativar e revisar")}
          </button>
        ))}
      {live && (
        <>
          <h4>{l("Current suggestions", "Sugestões atuais")}</h4>
          <p>
            {l(
              "Check scope, values and negations. Hints can be wrong. Drafts are local and discarded on navigation.",
              "Confira contexto, valores e negações. Sugestões podem estar erradas. Rascunhos locais se perdem ao navegar.",
            )}
          </p>
          {Object.entries({
            all: l("All", "Todos"),
            conflict: l("Conflicts", "Conflitos"),
            duplicate: l("Duplicates", "Repetições"),
            similar: l("Related", "Relacionados"),
          }).map(([key, name]) => (
            <button
              key={key}
              disabled={filter === key}
              onClick={() => {
                select(key);
                go(0);
              }}
            >
              {name}
            </button>
          ))}
          <p>
            {pairs.length
              ? `${start + 1}–${Math.min(start + limit, pairs.length)} / ${pairs.length}`
              : l("No pairs to review.", "Nenhum par para revisar.")}
          </p>
          {pairs.slice(start, start + limit).map((p) => {
            const a = live.notes.get(p.keep)!,
              b = live.notes.get(p.drop)!;
            return (
              <Pair
                key={JSON.stringify([a.key, a.revision, b.key, b.revision])}
                a={a}
                b={b}
                reason={p.reason}
                apply={apply}
                l={l}
              />
            );
          })}
          {pairs.length > limit && (
            <>
              <button disabled={!start} onClick={() => go(start - limit)}>
                {l("Previous", "Anterior")}
              </button>
              <button
                disabled={start + limit >= pairs.length}
                onClick={() => go(start + limit)}
              >
                {l("Next", "Próximo")}
              </button>
            </>
          )}
          {!!live.old.length && (
            <details>
              <summary>
                {l("90+ days since update", "90 dias ou mais sem atualização")}{" "}
                · {live.old.length}
              </summary>
              <p>
                {l(
                  "Age does not imply an error.",
                  "O tempo não indica que a nota está errada.",
                )}
              </p>
              {live.old.map((o) => {
                const n = live.notes.get(o.key)!;
                return (
                  <article key={o.key}>
                    <b>{o.key}</b> · {o.days}d<p>{n.text}</p>
                    {onEdit && (
                      <button onClick={() => onEdit(n)}>
                        {l("Edit below", "Editar abaixo")}
                      </button>
                    )}
                  </article>
                );
              })}
            </details>
          )}
        </>
      )}
    </details>
  );
}
