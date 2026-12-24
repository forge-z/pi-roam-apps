import { test } from "node:test";
import assert from "node:assert/strict";
import { due, summarize } from "./dream.ts";
const cutoff = Date.parse("2026-01-02T06:00:00Z");
test("03:00 São Paulo: catch up once, no backfill before the cutoff or after clock rollback", () => {
  const day = 86400000;
  assert.equal(due(cutoff - day, cutoff - 1), false);
  assert.equal(due(cutoff - day, cutoff), true);
  assert.equal(due(cutoff, cutoff + 3600000), false);
  assert.equal(due(cutoff + day, cutoff), false);
  assert.equal(due(cutoff, cutoff + 10 * day + 3600000), true);
});
test("counts only, no hidden notes, text, keys, history, captures or accidental changes", () => {
  const note = (key, text) => ({
    key,
    text,
    source: "sample",
    date: "2025-01-01",
    history: [{ text: "old" }],
  });
  const data = JSON.stringify([
    note("one", "Editor: A"),
    note("two", "Editor: A"),
    note("three", "Editor: B"),
    ...["auto.language", "episode.1", "procedure.example", "memory.review"].map(
      (k) => note(k, "Editor: A"),
    ),
  ]);
  assert.deepEqual(summarize(data, cutoff), {
    at: cutoff,
    notes: 3,
    duplicates: 1,
    conflicts: 2,
    similar: 0,
    aged: 3,
  });
});
import { audit, suggestion, consolidate } from "./curate.ts";
const sample = (...texts) =>
  JSON.stringify(
    texts.map((text, i) => ({
      key: `fact-${i}`,
      revision: `r${i}`,
      date: "2025-01-01",
      source: "manual",
      text,
    })),
  );
test("opt-in concept comparison bridges languages without assuming identical intent", () => {
  const raw = sample(
    "Testar antes de publicar",
    "Run tests before deployment",
    "Testar permissões",
  );
  assert.deepEqual(audit(raw), []);
  assert.deepEqual(audit(raw, true), [
    {
      keep: "fact-0",
      drop: "fact-1",
      reason: "related concepts; verify scope",
    },
  ]);
  const report = summarize(raw, cutoff);
  assert.equal(report.similar, 1);
  assert.doesNotMatch(JSON.stringify(report), /fact-|deployment|Testar/);
});
test("numeric disagreement, changed sign and negation outrank duplicates; short unrelated items stay separate", () => {
  for (const [a, b] of [
    ["Prazo de entrega 15 dias", "Prazo de entrega 30 dias"],
    ["Temperatura mínima -5", "Temperatura mínima 5"],
    ["Enviar alertas urgentes", "Não enviar alertas urgentes"],
    ["Backup database", "Never restore SQL"],
  ]) {
    const raw = sample("Z", "Z", a, b);
    const pairs = audit(raw, true);
    assert.deepEqual(
      pairs.map((p) => p.reason),
      ["possible conflict", "duplicate"],
    );
    assert.equal(suggestion(a, b, pairs[0].reason), "");
    assert.equal(summarize(raw, cutoff).conflicts, 1);
  }
  assert.deepEqual(audit(sample("Bancos 1", "Bancos 2", "Testes 1"), true), []);
});
test("drafts never silently choose between case variants, omit content or shorten long notes", () => {
  assert.equal(suggestion("A", "A", "duplicate"), "A");
  assert.equal(suggestion("A", "a", "duplicate"), "");
  assert.equal(suggestion("A", "B", "related"), "A · B");
  assert.equal(suggestion("A".repeat(499), "B", "related"), "");
});
test("stale decisions fail closed on either side even after swapping the retained key", () => {
  const raw = sample("Teste 1", "Teste 2");
  const decision = {
    keep: "fact-1",
    drop: "fact-0",
    keepRevision: "r1",
    dropRevision: "r0",
    text: "Revisado",
    date: "2026-01-02",
    revision: "r3",
  };
  for (const k of ["keepRevision", "dropRevision"])
    assert.deepEqual(consolidate(raw, { ...decision, [k]: "stale" }), {
      status: "conflict",
    });
  const next = JSON.parse(consolidate(raw, decision).data);
  assert.equal(next.length, 1);
  assert.equal(next[0].key, "fact-1");
  assert.equal(next[0].history[0].text, "Teste 2");
  assert.equal(JSON.parse(raw).length, 2);
});
test("Dream flags opposite states and changed time units on the same subject only", () => {
  for (const [a, b] of [
    ["Alertas de estoque ativados", "Alertas de estoque desativados"],
    ["Acesso ao projeto permitido", "Acesso ao projeto bloqueado"],
    ["Project dashboard public", "Project dashboard private"],
    ["Backup validation required", "Backup validation optional"],
    ["Validation before deployment", "Validation after deployment"],
    ["Prazo de entrega 2 dias", "Prazo de entrega 2 semanas"],
    ["Session timeout 10 minutes", "Session timeout 10 hours"],
  ]) {
    const raw = sample(a, b);
    assert.equal(summarize(raw, cutoff).conflicts, 1, a);
    assert.equal(audit(raw).length, 0);
    assert.equal(suggestion(a, b, audit(raw, true)[0].reason), "");
  }
  for (const pair of [
    ["Project dashboard public", "Project repository private"],
    ["Session timeout 10 minutes", "Session timeout 10 minutos"],
    ["Access allowed", "Access blocked"],
    ["Backup validation required or optional", "Backup validation optional"],
  ])
    assert.equal(summarize(sample(...pair), cutoff).conflicts, 0);
});
