import { posix } from "node:path";
import { inspect } from "./archive.ts";
import type { Grid } from "./contract.ts";
import { attributes, point } from "./workbook.ts";

// A deliberately small read-only subset of SpreadsheetML. Names here are fixed
// element names, not workbook input. Never interpret markup, URLs or formulas.
function* elements(xml: string, name: string) {
  const tag = new RegExp(
    `<(\\/?)(?:[\\w.-]+:)?${name}(?=[\\s/>])([^<>]*)>`,
    "g",
  );
  let open: { start: number; attrs: Map<string, string> } | undefined;
  let count = 0;
  for (const m of xml.matchAll(tag)) {
    if (m[1]) {
      if (!open) throw Error("Unexpected end tag");
      yield { attrs: open.attrs, body: xml.slice(open.start, m.index) };
      open = undefined;
    } else {
      if (open || ++count > 150000) throw Error("Unsupported element list");
      const attrs = attributes(m[2]!);
      if (m[2]!.endsWith("/")) yield { attrs, body: "" };
      else open = { start: m.index + m[0].length, attrs };
    }
  }
  if (open) throw Error("Missing end tag");
}
const entities = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["apos", "'"],
  ["quot", '"'],
]);
function decode(text: string) {
  // Even a string table entry referenced thousands of times has a bounded
  // decode cost. Long text is marked and clipped again for the panel.
  return text
    .slice(0, 12288)
    .replace(
      /&(amp|lt|gt|apos|quot|#\d{1,7}|#x[\da-fA-F]{1,6});/g,
      (_, key: string) =>
        entities.get(key) ??
        String.fromCodePoint(
          key.startsWith("#x")
            ? parseInt(key.slice(2), 16)
            : Number(key.slice(1)),
        ),
    );
}
function rich(xml: string) {
  let text = "";
  for (const { body } of elements(xml, "t")) {
    text += decode(body);
    if (text.length > 1024) break;
  }
  return text;
}

// Resolve only against the screened, in-memory archive. Never follow a target
// on disk or infer a note's sheet from a filename or ZIP entry order.
function related(parts: Map<string, string>, part: string, kind: string) {
  const dir = posix.dirname(part);
  const rels = parts.get(`${dir}/_rels/${posix.basename(part)}.rels`) ?? "";
  if (rels.includes("<!")) throw Error("Unsupported relationships");
  let xml: string | undefined;
  for (const { attrs } of elements(rels, "Relationship")) {
    if (!attrs.get("Type")?.endsWith("/" + kind)) continue;
    const target = attrs.get("Target");
    if (
      !target ||
      xml !== undefined ||
      (attrs.get("TargetMode") ?? "Internal") !== "Internal"
    )
      throw Error("Unsupported relationship");
    const name = posix.normalize(
      target.startsWith("/") ? target.slice(1) : `${dir}/${target}`,
    );
    xml = parts.get(name);
    if (xml === undefined) throw Error("Missing relationship target");
  }
  if (xml?.includes("<!")) throw Error("Unsupported related part");
  return xml ?? "";
}

export function spreadsheet(input: Buffer, sheet: number): Grid {
  const parts = new Map<string, string>();
  const { workbook } = inspect(input, "xlsx", parts);
  const visible = workbook.sheets.filter(
    ([, id]) => !workbook.hiddenSheets.has(id) && workbook.links.has(id),
  );
  const selected = visible[sheet - 1];
  if (!selected) throw Error("Unknown sheet");
  const sheets = visible.map(([title]) => decode(title));
  if (sheets.some((title) => title.length > 128)) throw Error("Sheet title");
  const part = workbook.links.get(selected[1])!;
  const xml = parts.get(part)!;
  const grid: Grid = { sheet, sheets, cells: [], limited: false };
  function clip(text: string) {
    if (text.length <= 1024) return text;
    grid.limited = true;
    return text.slice(0, 1023).toWellFormed() + "…";
  }
  const strings: string[] = [];
  const shared = related(parts, "xl/workbook.xml", "sharedStrings");
  for (const { body } of elements(shared, "si")) {
    strings.push(rich(body));
  }
  const notes = new Map<string, string>();
  for (const kind of ["comments", "threadedComment"]) {
    const comments = related(parts, part, kind);
    for (const { attrs, body } of elements(
      comments,
      kind === "comments" ? "comment" : "ThreadedComment",
    )) {
      const ref = attrs.get("ref")?.replaceAll("$", "");
      if (!ref) throw Error("Missing comment address");
      if (notes.size >= 5000) {
        grid.limited = true;
        break;
      }
      const note =
        kind === "comments"
          ? rich(body)
          : decode(elements(body, "text").next().value?.body ?? "");
      if (!note) continue;
      const previous = notes.get(ref);
      const text = previous === undefined ? note : `${previous}\n${note}`;
      notes.set(ref, clip(text));
    }
  }

  const hiddenCols = new Uint8Array(16385);
  const hiddenRows = new Set<number>();
  const hidden = (attrs: Map<string, string>) =>
    ["1", "true"].includes(decode(attrs.get("hidden") ?? "").trim());
  let lastColumn = 0;
  for (const { attrs } of elements(xml, "col")) {
    if (!hidden(attrs)) continue;
    const first = Number(attrs.get("min")),
      last = Number(attrs.get("max"));
    if (!(lastColumn < first && first <= last && last <= 16384))
      throw Error("Invalid hidden columns");
    hiddenCols.fill(1, first, last + 1);
    lastColumn = last;
  }
  const columns = new Set<number>();
  const seen = new Set<string>();
  let remaining = 200000;
  function add(ref: string, value: string, formula?: string) {
    const comment = notes.get(ref);
    notes.delete(ref);
    if (!value && formula === undefined && !comment) return;
    const { col, row } = point(ref);
    if (col > 16384 || row > 1048576) throw Error("Cell out of bounds");
    if (hiddenCols[col] || hiddenRows.has(row)) return;
    if (
      (!columns.has(col) && columns.size >= 64) ||
      grid.cells.length >= 5000
    ) {
      grid.limited = true;
      return;
    }
    columns.add(col);
    value = clip(value);
    if (formula !== undefined) formula = clip(formula);
    remaining -= value.length + (formula?.length ?? 0) + (comment?.length ?? 0);
    if (remaining < 0) {
      grid.limited = true;
      return;
    }
    if (seen.has(ref)) throw Error("Duplicate cell address");
    seen.add(ref);
    grid.cells.push({
      column: ref.replace(/\d+$/, ""),
      row,
      value,
      ...(formula !== undefined ? { formula } : {}),
      ...(comment ? { comment } : {}),
    });
  }
  for (const row of elements(xml, "row")) {
    if (hidden(row.attrs)) {
      if (!row.attrs.has("r")) throw Error("Missing hidden row number");
      hiddenRows.add(Number(row.attrs.get("r")));
      continue;
    }
    for (const { attrs, body } of elements(row.body, "c")) {
      if (grid.cells.length >= 5000 || remaining < 0) {
        grid.limited = true;
        return grid;
      }
      const ref = attrs.get("r")?.replaceAll("$", "");
      if (!ref) {
        grid.limited = true;
        continue;
      }
      const f = elements(body, "f").next().value;
      let value = decode(elements(body, "v").next().value?.body ?? "");
      switch (attrs.get("t")) {
        case "s": {
          const text = strings[Number(value)];
          if (!/^\d+$/.test(value) || text === undefined)
            throw Error("Unknown shared string");
          value = text;
          break;
        }
        case "inlineStr":
          value = rich(body);
          break;
        case "b":
          value = value === "1" ? "TRUE" : value === "0" ? "FALSE" : value;
          break;
      }
      add(ref, value, f ? decode(f.body) : undefined);
    }
  }
  for (const ref of notes.keys()) add(ref, "");
  return grid;
}
