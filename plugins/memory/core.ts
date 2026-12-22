import { concepts, similarity } from "./concepts.ts";
export type Note = {
  key: string;
  text: string;
  source: string;
  date: string;
  revision: string;
};
export function parse(data: string): Note[] {
  return JSON.parse(data);
}
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const sensitive =
  /(?:bearer\s+|(?:token|senha|password|secret|api[-_ ]?key)\s*[:=]|-----BEGIN|sk-[\w-]{12}|gh[pousr]_|https?:\/\/\S*\?)/i;
export function update(data: string, input: Note & { expected: string }) {
  const { key, expected, revision, date } = input;
  const text = input.text.trim(),
    source = input.source.trim();
  if (
    !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(key) ||
    !revision ||
    revision === expected
  )
    return { status: "invalid" };
  const notes = parse(data),
    old = notes.find((n) => n.key === key);
  if ((old?.revision ?? "") !== expected) return { status: "conflict" };
  const rest = notes.filter((n) => n.key !== key);
  if (input.text === "")
    return old
      ? { status: "deleted", data: JSON.stringify(rest) }
      : { status: "missing" };
  if (
    !text ||
    !source ||
    /[\r\n]/.test(text + source) ||
    sensitive.test([key, text, source].join(" "))
  )
    return { status: "blocked" };
  if (old?.text === text && old.source === source)
    return { status: "unchanged" };
  if (rest.length >= 100) return { status: "full" };
  return {
    status: "saved",
    data: JSON.stringify([{ key, text, source, revision, date }, ...rest]),
  };
}
export function recall(
  data: string,
  query: string,
  offset = 0,
  semantic = false,
) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const vector = concepts(query);
  const matches = parse(data).filter((n) => {
    const line = fold([n.key, n.text, n.source].join(" "));
    return words.every((w) => line.includes(w));
  });
  if (semantic && vector.size) {
    const related = parse(data)
      .filter(
        (n) =>
          !n.key.startsWith("memory.") && !matches.some((m) => m.key === n.key),
      )
      .map((n) => ({ n, score: similarity(vector, n.key + " " + n.text) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score);
    matches.push(...related.map((r) => r.n));
  }
  return { total: matches.length, notes: matches.slice(offset, offset + 10) };
}
