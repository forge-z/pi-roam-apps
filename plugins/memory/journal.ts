import { stored, textLimit, type Note, type Snapshot } from "./core.ts";
// Only called for a verified committed person entry, never the model's reply.
export function journal(
  input: string,
  person: string,
  id: number,
  data: Snapshot,
) {
  const match = /^pi memory: (?:episode|episódio|episodio) (.+)$/iu.exec(
    input.trim(),
  );
  if (match) return episode(match[1].trim(), person, id, data);
}
export function episode(
  text: string,
  person: string,
  id: number,
  data: Snapshot,
) {
  if (!Number.isSafeInteger(id) || id < 1) return;
  if (!text || text.length > textLimit) return;
  const key = `episode.${id}`;
  if (stored(data).some((n) => n.key === key)) return;
  return { key, text, expected: "", source: `entry:${person}:${id}` };
}
// Short, named checklists are recalled as data, not executable automations.
export function procedure(
  input: string,
  person: string,
  id: number,
  data: Snapshot,
) {
  const m =
    /^pi memory: (?:procedure|procedimento) ([a-z0-9][a-z0-9_-]{0,39}) (.+)$/i.exec(
      input.trim(),
    );
  if (!m || !Number.isSafeInteger(id) || id < 1) return;
  const steps = m[2].split(" -> ").map((s) => s.trim());
  if (
    steps.length < 2 ||
    steps.length > 6 ||
    steps.some((s) => !s || s.length > 90)
  )
    return;
  const text = steps.map((s, i) => `${i + 1}. ${s}`).join(" ");
  if (text.length > 220) return;
  const key = "procedure." + m[1].toLowerCase();
  return nextEntry(stored(data), `entry:${person}:`, id, key, text);
}
// Procedures and AI proposals may only replace an earlier entry from the same source.
export function nextEntry(
  notes: readonly Note[],
  prefix: string,
  id: number,
  key: string,
  text: string,
) {
  const old = notes.find((n) => n.key === key);
  if (
    old &&
    (!old.source.startsWith(prefix) ||
      !(Number(old.source.slice(prefix.length)) < id))
  )
    return;
  return { key, text, expected: old?.revision ?? "", source: prefix + id };
}
