import { stored, manualKey, parse, update, type Note } from "./core.ts";
const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const editable = (n: Note) => manualKey(n.key);
export function audit(data: string) {
  const notes = parse(data).filter(editable);
  const pairs = [];
  const terms = notes.map(
    (n) => new Set(normal(n.text).match(/\p{L}+|\d+/gu) ?? []),
  );
  for (const [i, a] of notes.entries())
    for (let j = i + 1; j < notes.length; j++) {
      const b = notes[j];
      const overlap = [...terms[i]].filter((t) => terms[j].has(t)).length;
      const similar =
        overlap >= 5 &&
        overlap / (terms[i].size + terms[j].size - overlap) >= 0.8;
      const same = normal(a.text) === normal(b.text);
      const topic = (n: Note) =>
        /^([^:=]{3,40})[:=]/.exec(normal(n.text))?.[1].trim();
      const negative = (words: Set<string>) =>
        ["never", "nunca", "não", "not"].some((w) => words.has(w));
      const conflict =
        (topic(a) && topic(a) === topic(b)) ||
        (overlap >= 4 &&
          overlap >= 0.8 * Math.max(terms[i].size, terms[j].size) &&
          negative(terms[i]) !== negative(terms[j]));
      if (same || conflict || similar)
        pairs.push({
          keep: a.key,
          drop: b.key,
          reason: same
            ? "duplicate"
            : conflict
              ? "possible conflict"
              : "related wording; check for contradiction",
        });
    }
  return pairs;
}
export type Merge = {
  keep: string;
  drop: string;
  keepRevision: string;
  dropRevision: string;
  text: string;
  revision: string;
  date: string;
};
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
  const rest = JSON.stringify(notes.filter((n) => n !== b));
  const out = update(rest, {
    ...a,
    text: m.text,
    source: `merged:${a.key}+${b.key}`,
    expected: a.revision,
    date: m.date,
    revision: m.revision,
  });
  return out.status === "unchanged" ? { status: "saved", data: rest } : out;
}
const day = 86400000;
export function stale(data: string, now = Date.now()) {
  return parse(data)
    .filter(editable)
    .flatMap((n) => {
      const days = Math.floor((now - Date.parse(n.date)) / day);
      return days >= 90 ? [{ key: n.key, days }] : [];
    })
    .sort((a, b) => b.days - a.days);
}
export function weekly(data: string, person: string, now = Date.now()) {
  const setting = parse(data).find(
    (n) => n.key === "memory.review" && n.text === `weekly:${person}`,
  );
  if (!setting || !(now - Date.parse(setting.date) >= 7 * day)) return;
  const count = stale(data, now).length,
    pairs = audit(data).length;
  return {
    change: {
      key: setting.key,
      text: setting.text,
      expected: setting.revision,
      source: `review:${now}`,
      revision: crypto.randomUUID(),
      date: new Date(now).toISOString(),
    },
    summary:
      count || pairs
        ? `Pi Memory review: ${count} manual notes aged 90+ days, ${pairs} candidate pairs. No changes made to facts.`
        : "",
  };
}
