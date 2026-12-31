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
// Decoded rows are local to one read or batch. Only parse() projects current notes.
export type Snapshot = string | readonly StoredNote[];
export function stored(data: Snapshot): readonly StoredNote[] {
  return typeof data === "string" ? JSON.parse(data) : data;
}
export function parse(data: Snapshot): Note[] {
  return stored(data).map(({ history, ...note }) => note);
}
export function manualKey(key: string) {
  return !/^(memory|auto|episode|procedure)\./.test(key);
}
export function history(data: Snapshot, key: string) {
  return manualKey(key)
    ? (stored(data).find((n) => n.key === key)?.history ?? [])
    : [];
}
export const sensitive =
  /(?:bearer\s+|(?:token|senha|password|secret|api[-_ ]?key)\s*[:=]|-----BEGIN|sk-[\w-]{12}|gh[pousr]_|https?:\/\/\S*\?)/i;
type Change = Note & { expected: string };
export function update(data: Snapshot, input: Change) {
  const { status, notes } = applyChange(data, input);
  return notes ? { status, data: JSON.stringify(notes) } : { status };
}
export function applyChange(data: Snapshot, input: Change) {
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
    return old ? { status: "deleted", notes: rest } : { status: "missing" };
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
  return { status: "saved", notes: [saved, ...rest] };
}
export function recall(
  data: Snapshot,
  query: string,
  offset = 0,
  semantic = false,
) {
  const { total, notes } = searchPage(data, query, offset, semantic);
  return { total, notes };
}
export function searchPage(
  data: Snapshot,
  query: string,
  offset: number,
  semantic: boolean,
) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const notes = stored(data);
  const matches = notes.filter((n) => {
    if (!words.length) return true;
    const line = fold([n.key, n.text, n.source].join(" "));
    return words.every((w) => line.includes(w));
  });
  const literal = matches.length;
  if (semantic && query.trim()) {
    const exact = new Set(matches.map((n) => n.key));
    const ranked = search(
      notes.filter((n) => !n.key.startsWith("memory.")),
      query,
    );
    matches.push(...ranked.filter((n) => !exact.has(n.key)));
  }
  return {
    total: matches.length,
    literal,
    notes: parse(matches.slice(offset, offset + 10)),
  };
}
