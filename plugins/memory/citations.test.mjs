import assert from "node:assert/strict";
import test from "node:test";
import { citedSearch, resolveCitation } from "./citations.ts";
import { update } from "./core.ts";

const note = (key, text) => ({
  key,
  text,
  revision: "v1",
  source: "synthetic label",
  date: "2026-01-02",
});
const book = "book-a";
const resolve = (notes, citation) => resolveCitation(notes, book, citation);

test("accent-folded hits cite exact original UTF-16 ranges, including combining marks", () => {
  const text = "📌 Demo: cafe\u0301 com açúcar e chá";
  const notes = [note("demo", text)];
  const query = (q) => {
    const {
      hits: [hit],
    } = citedSearch(notes, book, q);
    assert.equal(hit.revision, "v1");
    assert.equal(hit.match, "text");
    assert.doesNotMatch(hit.citation, /Demo|synthetic|cafe/);
    const result = resolve(notes, hit.citation);
    assert.equal(result.status, "current");
    return result.hit.text.slice(result.hit.start, result.hit.end);
  };
  assert.equal(query("CAFÉ"), "cafe\u0301");
  assert.equal(query("📌"), "📌");
  assert.equal(query("acucar cafe"), "cafe\u0301 com açúcar");
  assert.equal(query("chá"), "chá");
});

test("one book and one note type, before ranking or paging; no settings, history or source metadata in hits", () => {
  const data = [
    note("memory.ai", "metrics"),
    note("auto.style", "metrics"),
    note("episode.2", "metrics"),
    note("procedure.build", "metrics"),
    note("related", "monitoramento"),
    ...Array.from({ length: 10 }, (_, i) => note("item." + i, "metrics")),
  ];
  data[4].history = [note("related", "old content")];
  const saved = JSON.stringify(data);
  const page = (q, kind, offset = 0, related = false) =>
    citedSearch(saved, book, q, offset, related, kind);
  assert.equal(page("", "all").total, 14);
  for (const [kind, key] of [
    ["auto", "auto.style"],
    ["episode", "episode.2"],
    ["procedure", "procedure.build"],
  ])
    assert.deepEqual(
      page("metrics", kind).hits.map((h) => h.key),
      [key],
    );
  assert.equal(page("metrics", "manual").total, 10);
  const second = page("metrics", "manual", 10, true);
  assert.equal(second.total, 11);
  const hit = second.hits[0];
  assert.equal(hit.key, "related");
  assert.equal(hit.match, "related");
  assert.equal(hit.text.slice(hit.start, hit.end), "monitoramento");
  const metadata = page("synthetic", "episode").hits[0];
  assert.equal(metadata.match, "metadata");
  assert.equal(metadata.text.slice(metadata.start, metadata.end), "metrics");
  assert.equal(page("old content", "all").total, 0);
  assert.doesNotMatch(
    JSON.stringify([second, metadata]),
    /synthetic|old content|source|history/,
  );
  assert.equal(JSON.stringify(data), saved);
});

test("book and revision are bound to the reference; edits, restore and forgetting never substitute text", () => {
  const n = note("color", "Green");
  const { data } = update("[]", { ...n, expected: "" });
  const { citation } = citedSearch(data, book, "green").hits[0];
  assert.deepEqual(resolveCitation(data, "book-b", citation), {
    status: "wrong-book",
  });
  const added = update(data, { ...n, key: "extra", expected: "" }).data;
  assert.equal(resolve(added, citation).status, "current");
  const edit = (state, expected, revision, text) =>
    update(state, { ...n, expected, revision, text }).data;
  const changed = edit(added, "v1", "v2", "Blue");
  assert.deepEqual(resolve(changed, citation), { status: "stale" });
  const restored = edit(changed, "v2", "v3", n.text);
  assert.deepEqual(resolve(restored, citation), { status: "stale" });
  const removed = edit(restored, "v3", "v4", "");
  assert.deepEqual(resolve(removed, citation), { status: "missing" });
});

test("malformed, out-of-bounds and reserved citations fail closed; opaque IDs round-trip", () => {
  const n = { ...note("demo", "🌍 test"), revision: "v@2:# %" };
  const data = [n, { ...n, key: "memory.telegram" }];
  const { citation } = citedSearch(data, book, "").hits[0];
  assert.equal(resolve(data, citation).status, "current");
  for (const token of [
    "",
    citation.repeat(100),
    citation + "#0-1",
    citation.replace("demo", "memory.telegram"),
    ...["0-1", "1-2", "2-2", "3-2", "-1-2", "0-99", "00-2"].map((range) =>
      citation.replace(/#.*/, "#" + range),
    ),
  ])
    assert.deepEqual(resolve(data, token), { status: "invalid" });
});
