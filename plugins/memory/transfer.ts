import { manualKey, parse, update } from "./core.ts";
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
  if (json.length > 100000) return { status: "too large" };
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
    input.notes.length > 100
  )
    return { status: "invalid format" };
  const date = new Date().toISOString();
  for (const item of input.notes) {
    if (
      typeof item?.key !== "string" ||
      !manualKey(item.key) ||
      typeof item.text !== "string" ||
      item.text.length > 500 ||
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
