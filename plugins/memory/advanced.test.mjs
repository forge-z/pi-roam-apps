import test from "node:test";
import assert from "node:assert/strict";
import { journal } from "./journal.ts";
import { update } from "./core.ts";
const note = (key, text) => ({
  key,
  text,
  source: "manual",
  revision: key,
  date: "today",
});
test("episode is explicit, entry-linked, idempotent and subject to storage filters", () => {
  assert.equal(journal("normal message", "p", 1, "[]"), undefined);
  const j = journal("Pi Memory: Episódio Migramos o serviço.", "p", 42, "[]");
  assert.equal(j.source, "entry:p:42");
  assert.equal(j.key, "episode.42");
  assert.equal(
    journal("Pi Memory: episode New", "p", 42, JSON.stringify([j])),
    undefined,
  );
  assert.equal(
    update("[]", {
      ...j,
      text: "password=unsafe",
      revision: "x",
      date: "today",
    }).status,
    "blocked",
  );
});
import { audit, consolidate } from "./curate.ts";
test("review flags duplicates and topic conflicts, never merges automatically", () => {
  const data = JSON.stringify([
    note("a", "DB: Redis"),
    note("b", "db:   Redis"),
    note("c", "Editor: Vim"),
    note("d", "EDITOR = Code"),
    note("memory.ai", "DB: Redis"),
  ]);
  assert.deepEqual(audit(data), [
    { keep: "a", drop: "b", reason: "duplicate" },
    { keep: "c", drop: "d", reason: "possible conflict" },
  ]);
  const m = {
    keep: "a",
    drop: "b",
    keepRevision: "a",
    dropRevision: "b",
    text: "DB: Redis",
    revision: "new",
    date: "today",
  };
  assert.equal(
    consolidate(data, { ...m, dropRevision: "stale" }).status,
    "conflict",
  );
  assert.equal(
    consolidate(data, { ...m, drop: "memory.ai" }).status,
    "blocked",
  );
  assert.equal(consolidate(data, { ...m, text: "senha=test" }).data, undefined);
  assert.equal(JSON.parse(consolidate(data, m).data).length, 4);
});
import { recall } from "./core.ts";
test("bilingual concept search adds related notes after exact hits only when requested", () => {
  const data = JSON.stringify([
    note("a", "PostgreSQL"),
    note("b", "Docker"),
    note("c", "banco de dados"),
  ]);
  assert.equal(recall(data, "banco de dados").total, 1);
  assert.deepEqual(
    recall(data, "banco de dados", 0, true).notes.map((n) => n.key),
    ["c", "a"],
  );
  assert.equal(recall(data, "deployment", 0, true).total, 0);
});
import { procedure } from "./journal.ts";
import { relevant } from "./automatic.ts";
test("checklists are bounded, ordered, protected and discoverable by topic", () => {
  const cmd = "Pi Memory: procedimento deploy testar -> publicar";
  const p = procedure(cmd, "p", 9, "[]");
  assert.equal(p.text, "1. testar 2. publicar");
  assert.equal(procedure(cmd, "p", 8, JSON.stringify([p])), undefined);
  assert.equal(procedure(cmd, "other", 10, JSON.stringify([p])), undefined);
  assert.equal(
    procedure("Pi Memory: procedure deploy test", "p", 2, "[]"),
    undefined,
  );
  const book = (who) => JSON.stringify([note("memory.auto", "on:" + who), p]);
  assert.equal(relevant(book("p"), "p", "release")[0].key, "procedure.deploy");
  assert.equal(relevant(book("other"), "other", "release").length, 0);
});
