import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { DeskState, panel } from "./desk.ts";
import { spreadsheet } from "./spreadsheet.ts";
import { tableRows } from "./table.ts";
import { complex, excel, word } from "./test/fixtures.mjs";

// A sparse sheet with rich text, cached and uncached formulas, and notes in
// separate parts. Synthetic projection fixtures, not engine validation inputs.
const sheet = "xl/tabs/line_items.xml";
const rels = "xl/tabs/_rels/line_items.xml.rels";
const rows = `
<x:row r='2'>
  <x:c r='B2' t='s'><x:v>0</x:v></x:c>
  <x:c r='C2' t='inlineStr'><x:is><x:t>&lt;script&gt; &#x1F539;</x:t></x:is></x:c>
  <x:c r='AA2'><x:f>IF(A2&lt;4,10,0)</x:f><x:v>10</x:v></x:c>
</x:row>
<x:row r='3' hidden='true'><x:c r='A3'><x:v>hidden</x:v></x:c></x:row>
<x:row r='10'>
  <x:c r='A10'><x:v>hidden</x:v></x:c>
  <x:c r='C10' t='b'><x:v>1</x:v></x:c>
  <x:c r='D10'><x:f>1+1</x:f></x:c>
  <x:c r='AA10'><x:v>-2.7</x:v></x:c>
</x:row>
<x:row r='1048576'><x:c r='AA1048576'><x:v>2</x:v></x:c></x:row>`;
function fixture(mutate = () => {}) {
  return complex((parts) => {
    parts["xl/workbook.xml"] = parts["xl/workbook.xml"]
      .replace(`name="Inputs"`, `name="Inputs" state="veryHidden"`)
      .replace(`Line Items`, `Line &amp; Items`);
    parts["xl/_rels/workbook.xml.rels"] = parts[
      "xl/_rels/workbook.xml.rels"
    ].replace(
      "</Relationships>",
      `<Relationship Type="test/sharedStrings" Target="text.xml"/></Relationships>`,
    );
    parts[sheet] =
      `<x:worksheet><x:cols><x:col min="1" max="1" hidden="1"/></x:cols><x:sheetData>${rows}</x:sheetData></x:worksheet>`;
    parts["xl/text.xml"] =
      `<sst><si><r><t>Sample </t></r><r><t>&amp; &#65;</t></r></si></sst>`;
    parts[rels] =
      `<Relationships><Relationship Type="test/comments" Target="../notes.xml"/><Relationship Type="test/threadedComment" Target="/xl/thread.xml"/></Relationships>`;
    parts["xl/notes.xml"] =
      `<comments><authors><author>excluded</author></authors><commentList>
       <comment ref="B2"><text><r><t>Check </t></r><r><t>&lt;total&gt;</t></r></text></comment>
       <comment ref="B3"><text><t>hidden</t></text></comment>
       <comment ref="XFD22"><text><t>Blank note</t></text></comment>
       </commentList></comments>`;
    parts["xl/thread.xml"] =
      `<ThreadedComments><ThreadedComment ref="AA2" personId="excluded"><text>First</text></ThreadedComment><ThreadedComment ref="AA2"><text>Second</text></ThreadedComment></ThreadedComments>`;
    mutate(parts);
    return parts;
  });
}
const find = (grid, ref) => grid.cells.find((c) => c.column + c.row === ref);

test("reads only the selected sheet, joining real shared strings, notes and cache text by address", () => {
  const data = fixture();
  const grid = spreadsheet(data, 1);
  assert.deepEqual(grid.sheets, ["Line & Items", "Report"]);
  assert.equal(grid.limited, false);
  assert.equal(find(grid, "B2").value, "Sample & A");
  assert.equal(find(grid, "C2").value, "<script> 🔹");
  assert.equal(find(grid, "C10").value, "TRUE");
  assert.equal(find(grid, "B2").comment, "Check <total>");
  assert.equal(find(grid, "AA2").comment, "First\nSecond");
  assert.equal(find(grid, "XFD22").comment, "Blank note");
  assert.equal(find(grid, "AA2").formula, "IF(A2<4,10,0)");
  assert.equal(find(grid, "AA2").value, "10");
  assert.equal(find(grid, "D10").formula, "1+1");
  assert.equal(find(grid, "D10").value, "");
  assert.doesNotMatch(
    JSON.stringify(grid),
    /excluded|hidden|xl\/|Inputs|notes.xml/,
  );
  const report = spreadsheet(data, 2);
  assert.equal(report.cells.length, 1);
  assert.equal(report.cells[0].comment, undefined);
  assert.equal(find(spreadsheet(complex(), 2), "C2").formula, "");
  assert.throws(() => spreadsheet(data, 3));
  assert.throws(() => spreadsheet(word(), 1));
  assert.deepEqual(data, fixture());
});

test("column, text, formula and comment filters compose; sort keeps row coordinates and blanks last", () => {
  const grid = spreadsheet(fixture(), 1);
  const filter = { query: "", column: "", kind: "all" };
  const view = (extra, sort) => tableRows(grid, { ...filter, ...extra }, sort);
  assert.deepEqual(view().columns, ["B", "C", "D", "AA", "XFD"]);
  assert.deepEqual(view().visible, [2, 10, 22, 1048576]);
  assert.deepEqual(view({ query: "<TOTAL>" }).visible, [2]);
  assert.deepEqual(view({ query: "=if(a2" }).visible, [2]);
  assert.deepEqual(view({ query: "<total>", column: "C" }).visible, []);
  assert.deepEqual(view({ query: "1+1", kind: "formula" }).visible, [10]);
  assert.deepEqual(view({ kind: "comment" }).visible, [2, 22]);
  const sort = { column: "AA", descending: false };
  assert.deepEqual(view({}, sort).visible, [10, 1048576, 2, 22]);
  assert.deepEqual(
    view({}, { ...sort, descending: true }).visible,
    [2, 1048576, 10, 22],
  );
  assert.equal(view({}, sort).rows.get(10).get("AA").value, "-2.7");
  assert.deepEqual(grid, spreadsheet(fixture(), 1));
});

test("bounded preview, no relationship fallback or lookup outside the package", () => {
  const changeLink = (from, to) =>
    fixture((parts) => {
      parts[rels] = parts[rels].replace(from, to);
    });
  for (const target of [
    "../../outside.xml",
    "https://invalid.invalid/notes.xml",
  ]) {
    const data = changeLink("../notes.xml", target);
    assert.throws(() => spreadsheet(data, 1), /Missing relationship/);
  }
  const external = changeLink("Target=", 'TargetMode="External" Target=');
  assert.throws(() => spreadsheet(external, 1), /Unsupported Office package/);
  const duplicate = fixture((parts) => {
    parts["xl/notes.xml"] = "";
    parts[rels] = parts[rels].replace("test/threadedComment", "test/comments");
  });
  assert.throws(() => spreadsheet(duplicate, 1), /Unsupported relationship/);
  const long = fixture((parts) => {
    parts["xl/text.xml"] = `<sst><si><t>${"a".repeat(8000)}</t></si></sst>`;
  });
  const grid = spreadsheet(long, 1);
  assert.equal(grid.limited, true);
  assert.equal(find(grid, "B2").value.length, 1024);
  const repeated = fixture((parts) => {
    parts["xl/text.xml"] = `<sst><si><t>${"a".repeat(1000)}</t></si></sst>`;
    parts[sheet] =
      `<worksheet><sheetData>${Array.from({ length: 251 }, (_, i) => `<row r="${i + 1}"><c r="C${i + 1}" t="s"><v>0</v></c></row>`).join("")}</sheetData></worksheet>`;
  });
  const partial = spreadsheet(repeated, 1);
  assert.equal(partial.limited, true);
  assert.equal(partial.cells.length, 200);
  const many = fixture((parts) => {
    parts[sheet] =
      `<worksheet><sheetData>${Array.from({ length: 5001 }, (_, i) => `<row r="${i + 1}"><c r="B${i + 1}"><v>1</v></c></row>`).join("")}</sheetData></worksheet>`;
  });
  const limited = spreadsheet(many, 1);
  assert.equal(limited.limited, true);
  assert.equal(limited.cells.length, 5000);
});

test("table is read-only, bound to the active bytes and revision, rechecking permission and source before reply", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "office-grid-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = new DeskState();
  const file = "example.xlsx",
    path = join(dir, file);
  const data = fixture();
  await writeFile(path, data);
  state.select(file, data);
  const { revision } = state;
  const read = (check, extra) =>
    panel(state, dir, { action: "grid", revision, ...extra }, check);
  let checks = 0;
  const result = await read(async () => checks++);
  assert.deepEqual(result.grid, spreadsheet(data, 1));
  assert.equal(result.revision, revision);
  assert.equal(result.taken, false);
  assert.equal(checks, 1);
  assert.deepEqual(await readdir(dir), [file]);
  assert.deepEqual(await readFile(path), data);
  await assert.rejects(
    read(assert.fail, { file: "other.xlsx" }),
    /Take control/,
  );
  await assert.rejects(
    read(async () => {
      throw Error("Access withdrawn");
    }),
    /Access withdrawn/,
  );
  await assert.rejects(
    read(() => writeFile(path, excel())),
    /Source changed/,
  );
  await assert.rejects(read(assert.fail), /Changed/);
  await writeFile(path, data);
  await assert.rejects(
    read(async () => state.control(true, revision)),
    /Stale/,
  );
  await assert.rejects(read(assert.fail), /Stale/);
  assert.equal(state.busy, false);
});
