import { fold } from "./concepts.ts";
import { search } from "./ranking.ts";
export const capacity = 100;
export const textLimit = 500;
export const stamp = (date = new Date()) => ({
  revision: crypto.randomUUID(),
  date: date.toISOString(),
});
export type Note = {
  key: string;
  text: string;
  source: string;
  date: string;
  revision: string;
};
type StoredNote = Note & { history?: Note[] };
export function stored(data: string): StoredNote[] {
  return JSON.parse(data);
}
export function parse(data: string): Note[] {
  return stored(data).map(({ history, ...note }) => note);
}
export function manualKey(key: string) {
  return !/^(memory|auto|episode|procedure)\./.test(key);
}
export function history(data: string, key: string) {
  return manualKey(key)
    ? (stored(data).find((n) => n.key === key)?.history ?? [])
    : [];
}
export const sensitive =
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
  const notes = stored(data),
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
  if (rest.length >= capacity) return { status: "full" };
  const saved: StoredNote = {
    key,
    text,
    source,
    revision,
    date,
  };
  if (old && manualKey(key)) {
    const { history = [], ...previous } = old;
    if (history.some((n) => n.revision === revision))
      return { status: "invalid" };
    saved.history = [previous, ...history].slice(0, 5);
  }
  return {
    status: "saved",
    data: JSON.stringify([saved, ...rest]),
  };
}
export function recall(
  data: string,
  query: string,
  offset = 0,
  semantic = false,
) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const notes = parse(data);
  const matches = notes.filter((n) => {
    const line = fold([n.key, n.text, n.source].join(" "));
    return words.every((w) => line.includes(w));
  });
  if (semantic && query.trim()) {
    const exact = new Set(matches.map((n) => n.key));
    const ranked = search(
      notes.filter((n) => !n.key.startsWith("memory.")),
      query,
    );
    matches.push(...ranked.filter((n) => !exact.has(n.key)));
  }
  return { total: matches.length, notes: matches.slice(offset, offset + 10) };
}
