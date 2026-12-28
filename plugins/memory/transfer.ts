import {
  applyChange,
  capacity,
  manualKey,
  stored,
  textLimit,
  type Snapshot,
} from "./core.ts";
// At most six JSON characters per UTF-16 unit, plus keys and formatting.
export const transferLimit = 320_000;
export function exportNotes(data: Snapshot) {
  return JSON.stringify(
    {
      version: 1,
      notes: stored(data)
        .filter((n) => manualKey(n.key))
        .map(({ key, text }) => ({ key, text })),
    },
    null,
    2,
  );
}
export function importNotes(
  data: string,
  json: string,
): { status: string; data?: string } {
  if (json.length > transferLimit) return { status: "too large" };
  let input;
  try {
    input = JSON.parse(json);
  } catch {
    return { status: "invalid JSON" };
  }
  if (
    input?.version !== 1 ||
    !Array.isArray(input.notes) ||
    !input.notes.length ||
    input.notes.length > capacity
  )
    return { status: "invalid format" };
  const date = new Date().toISOString();
  // Stage validated additions in memory; encode once, only after the entire batch passes.
  let batch: Snapshot = data;
  for (const item of input.notes.reverse()) {
    if (
      typeof item?.key !== "string" ||
      !manualKey(item.key) ||
      typeof item.text !== "string" ||
      item.text.length > textLimit ||
      Object.keys(item).length !== 2
    )
      return { status: "invalid note" };
    const r = applyChange(batch, {
      key: item.key,
      text: item.text,
      source: "JSON import",
      expected: "",
      revision: crypto.randomUUID(),
      date,
    });
    if (!r.notes || r.status !== "saved") return { status: r.status };
    batch = r.notes;
  }
  return { status: "saved", data: JSON.stringify(batch) };
}
