import type { Merge } from "./contract.ts";
import { concepts } from "./concepts.ts";
import {
  stored,
  manualKey,
  parse,
  stamp,
  textLimit,
  update,
  type Note,
  type Snapshot,
} from "./core.ts";
const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const editable = (n: Note) => manualKey(n.key);
export function audit(data: Snapshot, dream = false) {
  const notes = parse(data).filter(editable);
  const pairs = [];
  // Normalize once per note, not for every pair (up to 4,950 per book).
  const exact = notes.map((n) => normal(n.text));
  const terms = exact.map((text) => new Set(text.match(/\p{L}+|\d+/gu) ?? []));
  const topics = exact.map((text) =>
    /^([^:=]{3,40})[:=]/.exec(text)?.[1].trim(),
  );
  const negative = terms.map((words) =>
    ["never", "nunca", "não", "not"].some((w) => words.has(w)),
  );
  const signals = dream ? notes.map((n) => features(n.text)) : [];
  for (const [i, a] of notes.entries())
    for (let j = i + 1; j < notes.length; j++) {
      const b = notes[j];
      const overlap = common(terms[i], terms[j]);
      const similar =
        overlap >= 5 &&
        overlap / (terms[i].size + terms[j].size - overlap) >= 0.8;
      const same = exact[i] === exact[j];
      const conflict =
        (topics[i] && topics[i] === topics[j]) ||
        (overlap >= 4 &&
          overlap >= 0.8 * Math.max(terms[i].size, terms[j].size) &&
          negative[i] !== negative[j]);
      const hint = dream && !same ? compare(signals[i], signals[j]) : undefined;
      if (same || conflict || similar || hint)
        pairs.push({
          keep: a.key,
          drop: b.key,
          reason: same
            ? "duplicate"
            : conflict || hint === "conflict"
              ? "possible conflict"
              : similar
                ? "related wording; check for contradiction"
                : "related concepts; verify scope",
        });
    }
  if (dream) {
    const priority = (reason: string) =>
      reason === "possible conflict" ? 0 : reason === "duplicate" ? 1 : 2;
    pairs.sort((a, b) => priority(a.reason) - priority(b.reason));
  }
  return pairs;
}
export type { Merge };
export function consolidate(
  data: string,
  m: Merge,
): { status: string; data?: string } {
  const notes = stored(data),
    a = notes.find((n) => n.key === m.keep),
    b = notes.find((n) => n.key === m.drop);
  if (!a || !b || a === b || !editable(a) || !editable(b) || !m.text.trim())
    return { status: "blocked" };
  if (a.revision !== m.keepRevision || b.revision !== m.dropRevision)
    return { status: "conflict" };
  const rest = notes.filter((n) => n !== b);
  const out = update(rest, {
    ...a,
    text: m.text,
    source: `merged:${a.key}+${b.key}`,
    expected: a.revision,
    date: m.date,
    revision: m.revision,
  });
  return out.status === "unchanged"
    ? { status: "saved", data: JSON.stringify(rest) }
    : out;
}
const day = 86400000;
export function stale(data: Snapshot, now = Date.now()) {
  return parse(data)
    .filter(editable)
    .flatMap((n) => {
      const days = Math.floor((now - Date.parse(n.date)) / day);
      return days >= 90 ? [{ key: n.key, days }] : [];
    })
    .sort((a, b) => b.days - a.days);
}
export function weekly(data: Snapshot, person: string, now = Date.now()) {
  const notes = stored(data);
  const setting = notes.find(
    (n) => n.key === "memory.review" && n.text === `weekly:${person}`,
  );
  if (!setting || !(now - Date.parse(setting.date) >= 7 * day)) return;
  const count = stale(notes, now).length,
    pairs = audit(notes).length;
  return {
    change: {
      key: setting.key,
      text: setting.text,
      expected: setting.revision,
      source: `review:${now}`,
      ...stamp(new Date(now)),
    },
    summary:
      count || pairs
        ? `Pi Memory review: ${count} manual notes aged 90+ days, ${pairs} candidate pairs. No changes made to facts.`
        : "",
  };
}
// Local review hints, never a truth score. Keep numbers and polarity out of
// the topic match so a changed limit or a negation can surface for review.
const ignored = new Set(
  "de do da dos das os as para por com sem uma um que em nos nas the and for from with this that use usar always sempre not never nao nunca without".split(
    " ",
  ),
);
// Compare explicit opposites only within the same dimension. Never infer a
// state from its absence, or resolve a mixed statement on the user's behalf.
const opposites = [
  [
    "enabled active ativados ativadas ativos ativas ativado ativada ativo ativa",
    "disabled inactive desativados desativadas inativos inativas desativado desativada inativo inativa",
  ],
  [
    "allowed permitted permitido permitida",
    "blocked forbidden proibido proibida bloqueado bloqueada",
  ],
  ["required mandatory obrigatorio obrigatoria", "optional opcional"],
  ["public publico publica", "private privado privada"],
  ["before antes", "after depois"],
];
const states = new Map(
  opposites.flatMap(([yes, no], i) => [
    ...yes.split(" ").map((word) => [word, i + 1] as const),
    ...no.split(" ").map((word) => [word, -(i + 1)] as const),
  ]),
);
const timeUnits = [
  "second seconds segundo segundos",
  "minute minutes minuto minutos",
  "hour hours hora horas",
  "day days dia dias",
  "week weeks semana semanas",
  "month months mes meses",
];
const units = new Map(
  timeUnits.flatMap((row, i) => row.split(" ").map((w) => [w, i] as const)),
);
function features(text: string) {
  const folded = normal(text).normalize("NFD").replace(/\p{M}/gu, "");
  const words = folded.match(/\p{L}+/gu) ?? [];
  const markers = new Set(
    words.flatMap((w) => (states.has(w) ? [states.get(w)!] : [])),
  );
  const durations = [...folded.matchAll(/\d\s*(\p{L}+)/gu)].flatMap(
    ([, word]) => (units.has(word) ? [units.get(word)!] : []),
  );
  const terms = new Set(words.filter((w) => w.length >= 3 && !ignored.has(w)));
  return {
    markers,
    durations,
    subject: new Set([...terms].filter((w) => !states.has(w) && !units.has(w))),
    terms,
    topics: concepts(text),
    negative: /\b(?:nunca|nao|sem|not|never|without|cannot|don['’]t)\b/.test(
      folded,
    ),
    numbers: (folded.match(/[+-]?\d+(?:[.,]\d+)*%?/g) ?? []).join("|"),
  };
}
function common<T>(a: Set<T>, b: Set<T>) {
  let total = 0;
  for (const t of a) if (b.has(t)) total++;
  return total;
}
function compare(
  a: ReturnType<typeof features>,
  b: ReturnType<typeof features>,
) {
  const overlap = common(a.terms, b.terms);
  const close =
    overlap >= 2 && overlap >= 0.75 * Math.max(a.terms.size, b.terms.size);
  const shared = common(a.topics, b.topics);
  const related =
    shared >= 2 && shared >= 0.75 * Math.max(a.topics.size, b.topics.size);
  const opposite = [...a.markers].some(
    (m) => b.markers.has(-m) && !a.markers.has(-m) && !b.markers.has(m),
  );
  const changedUnit =
    a.durations.length === 1 &&
    b.durations.length === 1 &&
    a.durations[0] !== b.durations[0];
  const sameSubject =
    a.subject.size >= 2 &&
    a.subject.size === b.subject.size &&
    common(a.subject, b.subject) === a.subject.size;
  if (sameSubject && (opposite || changedUnit)) return "conflict";
  if (!close && !related) return;
  if (
    a.negative !== b.negative ||
    (a.numbers && b.numbers && a.numbers !== b.numbers)
  )
    return "conflict";
  if (related || (close && overlap >= 3)) return "similar";
}
// A draft is strictly extractive. Never resolve a contradiction or truncate a note.
export function suggestion(a: string, b: string, reason: string) {
  if (reason === "possible conflict") return "";
  if (a === b) return a;
  if (normal(a) === normal(b)) return "";
  const text = a + " · " + b;
  return text.length <= textLimit ? text : "";
}
