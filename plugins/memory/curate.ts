import { parse, update, type Note } from "./core.ts";
const normal = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const editable = (n: Note) => !/^(memory|auto|episode|procedure)\./.test(n.key);
export function audit(data: string) {
  const notes = parse(data).filter(editable);
  const pairs = [];
  for (const [i, a] of notes.entries())
    for (const b of notes.slice(i + 1)) {
      const same = normal(a.text) === normal(b.text);
      const topic = (n: Note) =>
        /^([^:=]{3,40})[:=]/.exec(normal(n.text))?.[1].trim();
      if (same || (topic(a) && topic(a) === topic(b)))
        pairs.push({
          keep: a.key,
          drop: b.key,
          reason: same ? "duplicate" : "possible conflict",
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
  const notes = parse(data),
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
