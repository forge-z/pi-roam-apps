import { capacity, manualKey, parse, textLimit, update } from "./core.ts";
// At most six JSON characters per UTF-16 unit, plus keys and formatting.
export const transferLimit = 320_000;
export function exportNotes(data: string) {
  return JSON.stringify(
    {
      version: 1,
      notes: parse(data)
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
  // update prepends each new item. Preserve the order in the export.
  for (const item of input.notes.reverse()) {
    if (
      typeof item?.key !== "string" ||
      !manualKey(item.key) ||
      typeof item.text !== "string" ||
      item.text.length > textLimit ||
      Object.keys(item).length !== 2
    )
      return { status: "invalid note" };
    const r = update(data, {
      key: item.key,
      text: item.text,
      source: "JSON import",
      expected: "",
      revision: crypto.randomUUID(),
      date,
    });
    if (!r.data || r.status !== "saved") return { status: r.status };
    data = r.data;
  }
  return { status: "saved", data };
}
