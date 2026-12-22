import test from "node:test";
import assert from "node:assert/strict";
import { update, history, parse, recall } from "./core.ts";
import { audit, consolidate, stale, weekly } from "./curate.ts";
const note = (key, text, i) => ({
  key,
  text,
  source: "manual",
  revision: String(i),
  date: "2025-01-01",
  expected: i ? String(i - 1) : "",
});
function seed(key = "db") {
  let data = "[]";
  for (let i = 0; i < 8; i++)
    data = update(data, note(key, "value" + i, i)).data;
  return data;
}
test("five snapshots, no history in recall, no resurrection after forget", () => {
  const data = seed();
  const versions = history(data, "db");
  assert.deepEqual(
    versions.map((n) => n.revision),
    ["6", "5", "4", "3", "2"],
  );
  assert.ok(!JSON.stringify(versions).includes("history"));
  assert.equal(recall(data, "value6", 0, true).total, 0);
  assert.equal(recall(data, "").notes[0].history, undefined);
  const restore = { ...versions[0], revision: "new", expected: "7" };
  assert.equal(update(data, { ...restore, expected: "6" }).status, "conflict");
  const out = update(data, restore).data;
  assert.equal(parse(out)[0].text, "value6");
  assert.equal(history(out, "db")[0].revision, "7");
  assert.equal(
    update(out, { ...restore, expected: "new", revision: "end", text: "" })
      .data,
    "[]",
  );
  for (const key of [
    "memory.review",
    "auto.style",
    "procedure.demo",
    "episode.1",
  ])
    assert.ok(!seed(key).includes("history"));
});
test("merge keeps unrelated history, snapshots keep and removes drop", () => {
  const data = JSON.stringify(
    ["a", "b", "c"].flatMap((k) => JSON.parse(seed(k))),
  );
  const out = consolidate(data, {
    keep: "a",
    drop: "b",
    keepRevision: "7",
    dropRevision: "7",
    text: "final",
    revision: "new",
    date: "today",
  }).data;
  assert.equal(history(out, "a")[0].revision, "7");
  assert.deepEqual(history(out, "c"), history(data, "c"));
  assert.deepEqual(history(out, "b"), []);
});
test("review only suggests; weekly is sender scoped and due after seven days", () => {
  const now = Date.parse("2025-04-01");
  const data = JSON.stringify([
    note("a", "Always use release tags for every deployment", 0),
    note("b", "Never use release tags for every deployment", 0),
    note("auto.test", "test", 0),
    note("memory.review", "weekly:p", 0),
  ]);
  assert.equal(stale(data, now).length, 2);
  assert.equal(stale(data, now - 1).length, 0);
  assert.equal(audit(data).length, 1);
  assert.equal(weekly(data, "q", now), undefined);
  const due = weekly(data, "p", now);
  assert.match(due.summary, /2 manual/);
  const next = update(data, due.change).data;
  assert.equal(weekly(next, "p", now + 6 * 86400000), undefined);
  assert.ok(weekly(next, "p", now + 7 * 86400000));
});
