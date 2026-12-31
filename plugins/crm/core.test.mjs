import assert from "node:assert/strict";
import test from "node:test";
import { blank, change, contactsCSV, draftOf, metrics } from "./core.ts";
import { parseContacts, encode } from "./csv.ts";
const empty = { revision: 0, entries: [] };
const company = { ...blank("Company"), name: "Sample" };
const header = "company,name,email,phone\n";
function apply(board, input, error) {
  let n = 0;
  const answer = change(
    board,
    { revision: board.revision, ...input },
    () => `${board.revision}-${++n}`,
    "2030-04-14T00:00:00.000Z",
  );
  if (error) {
    assert.match(answer.message, error);
    assert.equal(answer.board, board);
  } else {
    assert.equal(answer.message, "");
    assert.equal(answer.board.revision, board.revision + 1);
  }
  return answer.board;
}
const save = (draft, id, note) => ({ action: "save", draft, id, note });
const remove = (id) => ({ action: "delete", id });
const importRows = (rows) => ({ action: "import", csv: header + rows });
const start = apply(
  empty,
  importRows("Sample,Person,person@example.invalid,+1010"),
);
const [org, person] = start.entries;
const deal = {
  ...blank("Deal"),
  name: "Pilot",
  company: org.id,
  contact: person.id,
  amount: "10.10",
  due: "2030-04-14",
  next: "Check result",
};
test("requires the exact revision, stable id and kind; rejects invalid links and duplicate keys", () => {
  apply(empty, { ...save(company), revision: undefined }, /Reload/);
  apply(start, { ...save(company), revision: 0 }, /Reload/);
  apply(start, save({ ...company, name: "  ＳAMPLE " }), /already exists/);
  apply(start, save(company, person.id), /not found/);
  apply(start, save(company, "missing"), /not found/);
  const two = apply(start, save({ ...company, name: "Second" }));
  const second = two.entries.at(-1).id;
  apply(two, save({ ...deal, company: second }), /contact/);
  apply(two, save({ ...deal, company: "missing" }), /company/);
  const b = apply(two, save(deal));
  apply(b, save({ ...draftOf(person), company: second }, person.id), /Unlink/);
  apply(b, save({ ...deal, name: " PIlot " }), /Duplicate/);
  for (const id of [person.id, org.id]) apply(b, remove(id), /linked/);
  const reduced = apply(b, remove(b.entries.at(-1).id));
  assert.equal(apply(reduced, remove(person.id)).entries.length, 2);
});
test("calendar, amount, closed stages, bounded notes and metrics", () => {
  for (const due of ["2030-02-29", "2030-06-31", "x"])
    apply(start, save({ ...deal, due }), /date/);
  for (const amount of ["1.111", "-1", "NaN", "1e10", "0,5"])
    apply(start, save({ ...deal, amount }), /amount/);
  apply(start, save({ ...deal, next: "" }), /Describe/);
  apply(start, save({ ...deal, stage: "Lost" }), /Clear/);
  let b = apply(start, save(deal));
  const { id, history: initial } = b.entries.at(-1);
  assert.equal(
    initial[0].text,
    "Created · Lead · Next: Check result 2030-04-14",
  );
  assert.deepEqual(metrics(b.entries, "2030-04-14"), {
    open: 1,
    amount: 10.1,
    decided: 0,
    won: 0,
    due: 1,
  });
  assert.equal(metrics(b.entries, "2030-04-13").due, 0);
  const follow = apply(b, save({ ...deal, due: "" }, id));
  assert.match(follow.entries.at(-1).history[0].text, /^Follow-up changed/);
  const won = { ...deal, stage: "Won", due: "", next: "" };
  b = apply(b, save(won, id, "Completed"));
  assert.match(b.entries.at(-1).history[0].text, /Lead → Won · Completed/);
  assert.deepEqual(metrics(b.entries, "2030-04-14"), {
    open: 0,
    amount: 0,
    decided: 1,
    won: 1,
    due: 0,
  });
  for (let i = 0; i < 41; i++) b = apply(b, save(won, id, String(i)));
  assert.equal(b.entries.at(-1).history.length, 40);
  assert.equal(b.entries.at(-1).history[0].text, "Updated · 40");
});
test("CSV import is atomic, validates bounds and detects duplicate contacts within and across batches", () => {
  for (const [line, error] of [
    ["Other,Test,PERSON@example.invalid,", /email/],
    ["Other,Test,,1 (010)", /phone/],
    ["sample,PeRson,,", /name/],
    ["Other,Other,,\0", /control/],
    ["Other,Test,not-an-email,", /email/],
  ])
    apply(start, importRows("First,New,,\n" + line), error);
  apply(empty, importRows("Other,Test,,\nOther,TEST,,"), /Line 3/);
  for (const csv of [
    header,
    header + '"bad,Person,,',
    header + "a,b,,extra,",
    header + '"a"z,b,,',
    header + "a,b,,\n".repeat(101),
    header + "a".repeat(65536),
    "a,b,c,d\na,b,c,d",
  ])
    assert.throws(() => parseContacts(csv));
  assert.equal(start.entries.length, 2);
  assert.equal(person.history[0].text, "Created · CSV import");
});
test("CSV quotes, BOM, escaped fields, formula defenses and international phone", () => {
  const csv = "\uFEFF" + header + '"Example, A","A ""B""",,+2020\r\n';
  const imported = apply(empty, { action: "import", csv });
  assert.deepEqual(
    parseContacts(contactsCSV(imported.entries)),
    parseContacts(csv),
  );
  for (const value of ["=1", " +1", "-4", "@X", "\u200b＝1", "＠x"])
    assert.ok(encode([[value]]).startsWith(`"'`));
});
test("record bound leaves the previous snapshot intact", () => {
  const full = {
    revision: 10,
    entries: Array.from({ length: 500 }, (_, i) => ({
      ...company,
      id: String(i),
      name: `Example ${i}`,
      history: [],
    })),
  };
  apply(full, save(company), /full/);
  assert.equal(full.entries.length, 500);
});
