import test from "node:test";
import assert from "node:assert/strict";
import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { final, pulse } from "./turn.ts";
const tag = "Telegram 123456/7 @owner:42";
const compact = {
  kind: CompactionEntry.kind,
  model: [{ role: "user", content: "Internal summary" }],
};
function fixture() {
  const sub = {
    type: "input",
    status: "placed",
    id: 2,
    entry: 1,
    conversationId: 1,
  };
  const run = { first: 1, inputs: [2] };
  const rows = [
    {
      ...inputDraft(
        { kind: "plugin", plugin: "forge.telegram", name: tag },
        "sample",
        [],
      ).entry,
      id: 1,
      conversationId: 1,
    },
  ];
  const add = (e) =>
    rows.push({ ...e, id: rows.length + 2, conversationId: 1 });
  const tools = (n) => {
    for (let i = 0; i < n; i++)
      add({
        kind: ToolResultEntry.kind,
        model: [{ role: "toolResult", toolName: "read", isError: false }],
      });
  };
  const finish = () => {
    add({
      kind: AssistantEntry.kind,
      model: [
        {
          role: "assistant",
          stopReason: "stop",
          content: [
            { type: "thinking", thinking: "private" },
            { type: "text", text: "Done" },
          ],
        },
      ],
    });
    sub.status = "done";
    sub.answer = rows.at(-1).id;
  };
  const tx = {
    submissionByRequest: (c, key) =>
      c === 1 && key === "inputs:plugin:forge.telegram:telegram:123456:7"
        ? sub
        : undefined,
    entry: (id) => rows.find((r) => r.id === id),
    scanEntries: (q, n, i = 0) => {
      assert.equal(q.minEntryId, 1);
      return {
        items: [...rows].reverse().slice(i, i + n),
        next: i + n < rows.length ? i + n : undefined,
      };
    },
  };
  return { tx, add, run, finish, tools, sub, rows };
}
test("progress and exact final across compaction, pagination and more than 200 entries", async () => {
  const { tx, run, tools, add, finish } = fixture();
  tools(34);
  add(compact);
  tools(4);
  assert.equal((await pulse(tx, 1, run, tag)).reads, 38);
  tools(215);
  add(compact);
  const p = await pulse(tx, 1, run, tag);
  assert.equal(p.matched, true);
  assert.equal(p.reads, 199);
  assert.equal(
    (await pulse(tx, 1, { ...run, inputs: [2, 3] }, tag)).matched,
    false,
  );
  finish();
  add(compact);
  assert.deepEqual(await final(tx, 1, tag), { kind: "reply", text: "Done" });
  for (const other of [
    "Telegram 123456/7",
    "Telegram 123456/8 @owner:42",
    "Scheduled task",
  ])
    assert.equal((await final(tx, 1, other)).kind, "skip");
});
test("never cross a reset, real user input, steer, later reply or incomplete submission", async () => {
  for (const e of [
    { kind: ResetEntry.kind },
    { kind: "pi.user", model: [{ role: "user" }] },
    inputDraft({ kind: "person", name: "Guest", person: "guest" }, "other", [])
      .entry,
  ]) {
    const { tx, add, finish, run } = fixture();
    add(e);
    add(compact);
    assert.equal((await pulse(tx, 1, run, tag)).matched, false);
    finish();
    assert.equal((await final(tx, 1, tag)).kind, "skip");
  }
  for (const mode of ["later", "partial", "unanswered", "wrong"]) {
    const { tx, sub, finish, rows, add } = fixture();
    finish();
    if (mode === "later") add(rows.at(-1));
    if (mode === "partial") rows.at(-1).model[0].stopReason = "length";
    if (mode === "unanswered") sub.status = "unanswered";
    if (mode === "wrong") sub.answer = 1;
    assert.equal((await final(tx, 1, tag)).kind, "skip");
  }
});

const marked = (text, phase = "commentary") => ({
  kind: AssistantEntry.kind,
  model: [
    {
      role: "assistant",
      stopReason: "toolUse",
      content: [
        { type: "thinking", thinking: "internal" },
        {
          type: "text",
          text,
          textSignature: JSON.stringify({ v: 1, id: "synthetic", phase }),
        },
        { type: "toolCall", name: "read", arguments: { path: "hidden" } },
      ],
    },
  ],
});
test("only public provider commentary on the exact active Telegram turn, oldest unseen first", async () => {
  const { tx, run, add, rows, tools, finish } = fixture();
  add(marked("First public note."));
  const first = rows.at(-1).id;
  tools(2);
  add(compact);
  add(marked("Second public note."));
  const second = rows.at(-1).id;
  assert.equal((await pulse(tx, 1, run, tag)).update, undefined);
  assert.deepEqual((await pulse(tx, 1, run, tag, 0)).update, {
    text: "First public note.",
    event: first,
  });
  assert.deepEqual((await pulse(tx, 1, run, tag, first)).update, {
    text: "Second public note.",
    event: second,
  });
  for (const p of [
    await pulse(tx, 1, run, tag, second),
    await pulse(tx, 1, run, tag + "x", 0),
    await pulse(tx, 1, { ...run, inputs: [2, 3] }, tag, 0),
  ])
    assert.equal(p.update, undefined);
  tools(202);
  add(marked("Unproven window."));
  assert.equal((await pulse(tx, 1, run, tag, 0)).update, undefined);
  finish();
  assert.equal((await pulse(tx, 1, run, tag, 0)).update, undefined);
});
test("unsigned text, model drafts, fake labels, final answers and sensitive updates stay out", async () => {
  for (const mutate of [
    (p) => delete p.textSignature,
    (p) => (p.textSignature = "not JSON"),
    (p) => (p.textSignature = '{"phase":"commentary"}'),
    (p) => (p.textSignature = '{"v":1,"id":"x","phase":"final_answer"}'),
    (p) => (p.type = "thinking"),
    (p, m) => m.content.push({ ...p }),
    (p, m) => (m.stopReason = "stop"),
    ...[
      "x".repeat(701),
      "password=fixture",
      "https://example.invalid/?secret",
      "PR #23 publicado.",
      "<analysis>private",
      "```example```",
    ].map((s) => (p) => (p.text = s)),
  ]) {
    const { tx, run, add } = fixture(),
      e = marked("commentary");
    mutate(e.model[0].content[1], e.model[0]);
    add(e);
    assert.equal(
      (await pulse(tx, 1, run, tag, 0)).update,
      undefined,
      String(mutate),
    );
  }
  for (const foreign of [
    { kind: ResetEntry.kind },
    inputDraft({ kind: "person", person: "owner", name: "Owner" }, "web", [])
      .entry,
    userLike(),
  ]) {
    const { tx, run, add } = fixture();
    add(foreign);
    add(marked("another turn"));
    assert.equal((await pulse(tx, 1, run, tag, 0)).update, undefined);
  }
  function userLike() {
    return inputDraft(
      { kind: "plugin", plugin: "forge.telegram", name: tag },
      "different submission",
      [],
    ).entry;
  }
});
