import test from "node:test";
import assert from "node:assert/strict";
import { complex, excel, word, slides, zip } from "./test/fixtures.mjs";
import { processDocument, plan } from "./document.ts";
import { inspect } from "./archive.ts";
import { check } from "./engine.ts";
const engine = process.env.OFFICE_TEST_BINARY;
const edit = {
  action: "edit",
  file: "demo.xlsx",
  format: "xlsx",
  changes: [{ target: "/Inputs/A1", value: "10" }],
};
test("no arbitrary paths, formulas, executable commands, duplicate edits or invalid cells", () => {
  for (const file of [
    "../demo.xlsx",
    "/demo.xlsx",
    "bad\\demo.xlsx",
    "other.xlsm",
  ])
    assert.throws(() => plan({ ...edit, file }));
  for (const target of [
    "/Inputs/XFE1",
    "/Sheet/AA0",
    "/A/A1048577",
    "../../A1",
    "/Sheet/A1:A2",
  ])
    assert.throws(() => plan({ ...edit, changes: [{ target, value: "1" }] }));
  for (const value of ["=1+1", " +3", "-cmd", "@demo", "x\n"])
    assert.throws(() =>
      plan({ ...edit, changes: [{ target: "/Inputs/A1", value }] }),
    );
  assert.throws(() =>
    plan({ ...edit, changes: [...edit.changes, ...edit.changes] }),
  );
  assert.equal(plan(edit)[0].props.type, "number");
});
test("reject damaged, mismatched and active packages; classify independent fixtures", () => {
  assert.throws(() => check(Buffer.from("not OfficeCLI")));
  assert.throws(() => inspect(word(), "xlsx"));
  assert.throws(() => inspect(excel().subarray(0, 140), "xlsx"));
  const corrupt = word();
  corrupt[90] ^= 1;
  assert.throws(() => inspect(corrupt, "docx"));
  for (const key of [
    "word/vbaProject.bin",
    "word/embeddings/child.xml",
    "../escape",
  ])
    assert.throws(() =>
      inspect(
        zip({
          "[Content_Types].xml": "x",
          "word/document.xml": "x",
          "_rels/.rels": "x",
          [key]: "x",
        }),
        "docx",
      ),
    );
  const data = inspect(excel(), "xlsx");
  assert.equal(data.missing, 0);
  assert.equal(data.formulas.length, 1);
  assert.equal(data.merges.length, 1);
});
test("worksheet references tolerate XML quoting and spacing without losing merges", () => {
  const sheet = "xl/worksheets/sheet1.xml";
  const read = (xml) =>
    inspect(
      zip({
        "[Content_Types].xml": "<Types/>",
        "_rels/.rels": "<Relationships/>",
        "xl/workbook.xml": "<workbook/>",
        [sheet]: `<worksheet>${xml}</worksheet>`,
      }),
      "xlsx",
    );
  const original = read(`<mergeCell ref='B2:C2'/>`);
  assert.deepEqual(original.merges, [sheet + ":B2:C2"]);
  const changed = read(
    `<c r = 'A1'><f>2+2</f><v>4</v></c><mergeCell ref = "B2:D2"/>`,
  );
  assert.deepEqual(
    changed.formulas.map((x) => JSON.parse(x)),
    [[sheet, "A1", [], "2+2"]],
  );
  assert.deepEqual(changed.merges, [sheet + ":B2:D2"]);
});
const call = (req, source) => processDocument(req, source, undefined, engine);
const preview = (format, data) =>
  call(
    { action: "inspect", format, file: "demo." + format, view: "text" },
    data,
  );
test(
  "independent workbook: cross-sheet formula, merged range, missing cache, no source change",
  { skip: !engine },
  async () => {
    const data = excel();
    const { output, warning } = await call(edit, data);
    assert.deepEqual(data, excel());
    assert.match(warning, /1 formula/);
    assert.equal(inspect(output, "xlsx").merges.length, 1);
    assert.match((await preview("xlsx", output)).content, /A1=10/);
    await assert.rejects(
      call({ ...edit, changes: [{ target: "/Summary/A1", value: "7" }] }, data),
    );
  },
);
test(
  "independent multi-run Word and negative PowerPoint validation",
  { skip: !engine },
  async () => {
    const out = await call(
      {
        action: "edit",
        format: "docx",
        file: "sample.docx",
        changes: [{ target: "/body/p[1]/r[1]", value: "Preços" }],
      },
      word(),
    );
    assert.match((await preview("docx", out.output)).content, /Preços2026/);
    await assert.rejects(preview("pptx", slides()));
  },
);
for (const format of ["xlsx", "docx", "pptx"])
  test("create and reopen " + format, { skip: !engine }, async () => {
    const out = await call({
      action: "create",
      format,
      changes: [
        { target: format === "xlsx" ? "/Sheet1/A1" : undefined, value: "Ação" },
      ],
    });
    assert.match((await preview(format, out.output)).content, /Ação/);
    if (format === "pptx") {
      const changed = await call(
        {
          action: "edit",
          file: "example.pptx",
          format,
          changes: [{ target: "/slide[1]/shape[1]", value: "Revisão" }],
        },
        out.output,
      );
      assert.match((await preview(format, changed.output)).content, /Revisão/);
    }
  });

test("shared formulas, attributes, references and sheet bindings are structural; cached results are not", () => {
  const data = inspect(complex(), "xlsx");
  const lines = "xl/tabs/line_items.xml";
  const change = (from, to, part = lines) =>
    inspect(
      complex((parts) => ({ ...parts, [part]: parts[part].replace(from, to) })),
      "xlsx",
    );
  assert.equal(data.formulas.length, 3);
  assert.equal(data.missing, 0);
  assert.deepEqual(data.merges, [lines + ":E3:G3"]);
  const equivalent = change(
    `<f t="shared" si="4"/><v>8</v>`,
    `<f si = '4' t='shared'></f>`,
  );
  assert.deepEqual(equivalent.formulas, data.formulas);
  assert.equal(equivalent.missing, 1);
  for (const [from, to] of [
    ['si="4"/', 'si="3"/'],
    ['t="shared"', 't="array"'],
    ["C1:C2", "C1:C3"],
    ["Inputs!A1", "Inputs!A2"],
    ['si="4"', 'si="4" ca="1"'],
    ['<f t="shared" si="4"/>', ""],
  ])
    assert.notDeepEqual(change(from, to).formulas, data.formulas);
  assert.notDeepEqual(
    change(
      "Inputs!$B$1",
      "Inputs!$B$2",
      "xl/workbook.xml",
    ).workbook.structure(),
    data.workbook.structure(),
  );
  assert.notDeepEqual(
    change(
      "worksheets/totals.xml",
      "worksheets/raw-data.xml",
      "xl/_rels/workbook.xml.rels",
    ).workbook.structure(),
    data.workbook.structure(),
  );
  assert.throws(
    () => change("C1:C2", "C1:C8").workbook.editable("/Line Items/C7"),
    /Formula cell/,
  );
});

test("reject direct edits to masters, followers and downstream formulas before invoking the engine", async () => {
  for (const target of ["/Line Items/C1", "/Line Items/C2", "/Report/A1"])
    await assert.rejects(
      processDocument(
        { ...edit, changes: [{ target, value: "42" }] },
        complex(),
        undefined,
        "not-an-engine",
      ),
      /Formula cell/,
    );
});
test(
  "independent multi-hop workbook preserves shared formulas and named inputs on a literal edit",
  { skip: !engine },
  async () => {
    const source = complex(),
      before = inspect(source, "xlsx");
    const { output, warning } = await call(edit, source);
    const after = inspect(output, "xlsx");
    assert.deepEqual(before.formulas, after.formulas);
    assert.deepEqual(before.merges, after.merges);
    assert.deepEqual(before.workbook.structure(), after.workbook.structure());
    assert.match(warning, /Recalculate in Excel/);
    assert.match((await preview("xlsx", output)).content, /A1=10/);
    assert.deepEqual(source, complex());
  },
);
