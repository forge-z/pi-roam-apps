// Independent minimal OPC packages, no OfficeCLI-generated input.
import { crc32 } from "node:zlib";
const u16 = (n) => {
  let b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
};
const u32 = (n) => {
  let b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
export function zip(files) {
  const local = [],
    central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text),
      key = Buffer.from(name);
    const common = [
      u16(20),
      u16(0),
      u16(0),
      u32(0),
      u32(crc32(data)),
      u32(data.length),
      u32(data.length),
      u16(key.length),
      u16(0),
    ];
    const entry = Buffer.concat([u32(0x04034b50), ...common, key, data]);
    local.push(entry);
    central.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        ...common,
        Buffer.alloc(10),
        u32(offset),
        key,
      ]),
    );
    offset += entry.length;
  }
  const table = Buffer.concat(central);
  return Buffer.concat([
    ...local,
    table,
    u32(0x06054b50),
    u32(0),
    u16(local.length),
    u16(local.length),
    u32(table.length),
    u32(offset),
    u16(0),
  ]);
}
const ns = "http://schemas.openxmlformats.org",
  rel = ns + "/officeDocument/2006/relationships";
const links = (...entries) =>
  `<Relationships xmlns="${ns}/package/2006/relationships">${entries.map(([kind, to], i) => `<Relationship Id="rId${i + 1}" Type="${rel}/${kind}" Target="${to}"/>`).join("")}</Relationships>`;
function office(parts, body) {
  return zip({
    "[Content_Types].xml": `<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Object.entries(
      parts,
    )
      .map(
        ([part, type]) =>
          `<Override PartName="/${part}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`,
      )
      .join("")}</Types>`,
    "_rels/.rels": links(["officeDocument", Object.keys(parts)[0]]),
    ...body,
  });
}
export function word() {
  return office(
    { "word/document.xml": "wordprocessingml.document.main" },
    {
      "word/document.xml": `<w:document xmlns:w="${ns}/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Budget</w:t></w:r><w:r><w:t>2026</w:t></w:r></w:p></w:body></w:document>`,
    },
  );
}
export function excel() {
  const sheet = ns + "/spreadsheetml/2006/main";
  return office(
    {
      "xl/workbook.xml": "spreadsheetml.sheet.main",
      "xl/worksheets/sheet1.xml": "spreadsheetml.worksheet",
      "xl/worksheets/sheet2.xml": "spreadsheetml.worksheet",
    },
    {
      "xl/workbook.xml": `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Inputs" sheetId="1" r:id="rId1"/><sheet name="Summary" sheetId="2" r:id="rId2"/></sheets></workbook>`,
      "xl/_rels/workbook.xml.rels": links(
        ["worksheet", "worksheets/sheet1.xml"],
        ["worksheet", "worksheets/sheet2.xml"],
      ),
      "xl/worksheets/sheet1.xml": `<worksheet xmlns="${sheet}"><sheetData><row r="1"><c r="A1"><v>9</v></c><c r="B1"><v>6</v></c></row></sheetData></worksheet>`,
      "xl/worksheets/sheet2.xml": `<worksheet xmlns="${sheet}"><sheetData><row r="1"><c r="A1"><f>Inputs!A1*Inputs!B1</f><v>54</v></c></row></sheetData><mergeCells count="1"><mergeCell ref="B2:C2"/></mergeCells></worksheet>`,
    },
  );
}
export function slides() {
  const p = ns + "/presentationml/2006/main",
    a = ns + "/drawingml/2006/main";
  return office(
    {
      "ppt/presentation.xml": "presentationml.presentation.main",
      "ppt/slides/slide1.xml": "presentationml.slide",
    },
    {
      "ppt/presentation.xml": `<p:presentation xmlns:p="${p}" xmlns:r="${rel}"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
      "ppt/_rels/presentation.xml.rels": links(["slide", "slides/slide1.xml"]),
      "ppt/slides/slide1.xml": `<p:sld xmlns:p="${p}" xmlns:a="${a}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name="Group"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Box"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:p><a:r><a:rPr b="1"/><a:t>Budget</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
    },
  );
}

// Three independently authored sheets, with a shared group, a named input,
// chained dependencies and nonstandard relationship targets.
export function complex(mutate = (parts) => parts) {
  const nsSheet = ns + "/spreadsheetml/2006/main";
  const paths = [
    "worksheets/raw-data.xml",
    "tabs/line_items.xml",
    "worksheets/totals.xml",
  ];
  const sheets = ["Inputs", "Line Items", "Report"];
  const sheet = (rows, extra = "") =>
    `<worksheet xmlns="${nsSheet}"><sheetData>${rows}</sheetData>${extra}</worksheet>`;
  return office(
    {
      "xl/workbook.xml": "spreadsheetml.sheet.main",
      ...Object.fromEntries(
        paths.map((p) => ["xl/" + p, "spreadsheetml.worksheet"]),
      ),
    },
    mutate({
      "xl/workbook.xml": `<workbook xmlns="${nsSheet}" xmlns:r="${rel}"><sheets>${sheets.map((title, i) => `<sheet name="${title}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames><definedName name="Rate">Inputs!$B$1</definedName></definedNames></workbook>`,
      "xl/_rels/workbook.xml.rels": links(
        ...paths.map((p) => ["worksheet", p]),
      ),
      "xl/worksheets/raw-data.xml": sheet(
        `<row r="1"><c r="A1"><v>5</v></c><c r="B1"><v>2</v></c></row><row r="2"><c r="A2"><v>4</v></c></row>`,
      ),
      "xl/tabs/line_items.xml": sheet(
        `<row r="1"><c r="C1"><f t="shared" ref="C1:C2" si="4">Inputs!A1*Rate</f><v>10</v></c></row><row r="2"><c r="C2"><f t="shared" si="4"/><v>8</v></c></row>`,
        `<mergeCells count="1"><mergeCell ref="E3:G3"/></mergeCells>`,
      ),
      "xl/worksheets/totals.xml": sheet(
        `<row r="1"><c r="A1"><f>SUM('Line Items'!C1:C2)</f><v>18</v></c></row>`,
      ),
    }),
  );
}
