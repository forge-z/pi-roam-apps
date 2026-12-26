import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validate, overlaps, suggest, matcher, review, diff } from "./core.ts";
import { store } from "./store.ts";
const draft = {
  name: "review-batch",
  description: "Review a batch",
  triggers: "review batch\nrevisar lote",
  body: "Read\nCompare\nReport",
};
test("only repeated phrases across distinct examples suggest a blank workflow", () => {
  assert.equal(suggest("Review batch · review batch"), undefined);
  assert.equal(suggest("Review batch\nREVIEW BATCH!"), undefined);
  const suggestion = suggest("Review batch one\nplease review batch two");
  assert.equal(suggestion.triggers, "review batch");
  assert.equal(suggestion.name, draft.name);
  assert.equal(suggestion.body, "");
  assert.ok(validate(suggestion));
});
test("duplicate checks and literal phrase tests are local, normalized and word bounded", () => {
  assert.equal(matcher(draft)("Please review: batch 2"), true);
  assert.equal(matcher(draft)("Revisar Lóte"), true);
  assert.equal(matcher(draft)("preview batches"), false);
  assert.equal(overlaps(draft, draft), "Name taken");
  const other = { ...draft, name: "sample" };
  assert.equal(overlaps(draft, other), "Same steps");
  other.body = "Other steps";
  assert.equal(overlaps(draft, other), "Same description");
  other.description = "Other description";
  assert.equal(overlaps(draft, other), "Shared trigger");
  other.triggers = "other trigger";
  assert.equal(overlaps(draft, other), "");
});
test("review is inert text with quoted metadata; rejects unsafe input", () => {
  const description = 'Check: "ready" # review';
  const output = review({ ...draft, description });
  assert.equal(
    output,
    `---\nname: "review-batch"\ndescription: ${JSON.stringify(description)}\ndisable-model-invocation: true\n---\n\n${draft.body}\n`,
  );
  for (const edit of [
    { name: "../not-a-name" },
    { name: "bad--slug" },
    { description: "test\n---" },
    { description: "\u2028" },
    { body: "\0" },
    { body: "\u202E" },
    { body: "x".repeat(6001) },
    { triggers: "!!!" },
  ])
    assert.throws(() => review({ ...draft, ...edit }));
});
test("changed spans keep adjacent context out and show insertion and removal direction", () => {
  assert.equal(
    diff(draft, { ...draft, body: "Read\nCheck\nReport" }),
    "body · line 2\n− Compare\n+ Check",
  );
  assert.equal(
    diff(draft, { ...draft, body: "Read\nReport" }),
    "body · line 2\n− Compare",
  );
  assert.equal(
    diff(draft, { ...draft, body: "Start\n" + draft.body }),
    "body · line 1\n+ Start",
  );
});
test("history survives reopen, rejects stale and cross-owner writes, bounds and clears records", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "library-test-"));
  const file = join(dir, "test.sqlite");
  let db = store(file);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const call = (input) => db.change("owner", input);
  const create = { action: "create", draft };
  assert.ok(call({ ...create, draft: { ...draft, name: "bad name" } }).message);
  const { selected: id } = call(create);
  assert.ok(id);
  assert.match(call(create).message, /Name taken/);
  assert.ok(call({ action: "save", id, draft, revision: 1 }).message);
  for (let revision = 1; revision <= 21; revision++)
    assert.equal(
      call({
        action: "save",
        id,
        revision,
        draft: { ...draft, body: `Update ${revision}` },
      }).message,
      "",
    );
  db.close();
  db = store(file);
  const open = { action: "open", id };
  assert.equal(call(open).history.length, 19);
  assert.equal(db.change("other", open).items.length, 0);
  const remove = { action: "delete", id, revision: 22 };
  assert.ok(db.change("other", remove).message);
  assert.ok(call({ action: "restore", id, revision: 22, target: 1 }).message);
  const restored = call({ action: "restore", id, revision: 22, target: 3 });
  assert.equal(restored.items[0].head.restoredFrom, 3);
  assert.equal(restored.items[0].head.draft.body, "Update 2");
  assert.equal(restored.history[0].revision, 22);
  assert.ok(call(remove).message);
  assert.equal(call({ ...remove, revision: 23 }).items.length, 0);
  assert.ok(call(open).message);
  assert.notEqual(call(create).selected, id);
});
test("restoring a taken name is refused; capacity cannot be exceeded", (t) => {
  const db = store(":memory:");
  t.after(() => db.close());
  const call = (input) => db.change("owner", input);
  const create = { action: "create", draft };
  const { selected: id } = call(create);
  call({
    action: "save",
    id,
    revision: 1,
    draft: { ...draft, name: "updated" },
  });
  call(create);
  assert.match(
    call({ action: "restore", id, revision: 2, target: 1 }).message,
    /Name taken/,
  );
  for (let i = 2; i < 30; i++)
    assert.ok(
      call({ ...create, draft: { ...draft, name: `item-${i}` } }).selected,
    );
  assert.match(
    call({ ...create, draft: { ...draft, name: "overflow" } }).message,
    /limit/,
  );
});
