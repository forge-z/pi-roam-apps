import test from "node:test";
import assert from "node:assert/strict";
import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { step } from "./bridge.ts";
import { final, pulse } from "./turn.ts";
const tag = "Telegram 123456/7 @owner:42";
const compact = {
  kind: CompactionEntry.kind,
  model: [{ role: "user", content: "Internal summary" }],
};
function fixture(inputTag = tag, text = "sample") {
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
        { kind: "plugin", plugin: "forge.telegram", name: inputTag },
        text,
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

const ownerMessage = {
  chat: { type: "private", id: 42 },
  from: { is_bot: false, id: 42 },
  message_id: 20,
  date: 100,
  text: "Check the change",
  message_thread_id: 4,
};
const parent = {
  ...ownerMessage,
  from: { is_bot: true, id: 123456 },
  message_id: 19,
  date: 88,
  text: "🙂 Source only",
};
const photo = {
  photo: [{ file_id: "synthetic", file_size: 20 }],
  text: undefined,
  caption: "Check this screenshot",
};
async function commentaryTurn(
  extra,
  { privateMain = async () => "1", commentary = true, muted = false } = {},
) {
  let state = { since: 50, offset: 0, muted },
    now = 10,
    request,
    turn,
    arms = 0;
  const posts = [],
    finals = [],
    probes = [];
  const input = { ...ownerMessage, ...extra };
  const api = {
    next: async () => ({ update_id: 7, message: input }),
    attachment: async () => "Synthetic image reference",
    completion: async (text, silent) => posts.push([text, silent]),
    send: async (text) => finals.push(text),
  };
  const pi = {
    main: async () => "1",
    privateMain,
    send: async (r) => {
      request = r;
      turn = fixture(r.tag, r.text);
      turn.add(marked("Review in progress."));
    },
    inspect: async (r) =>
      turn.sub.status === "done" ? final(turn.tx, 1, r.tag) : { kind: "wait" },
    progress: async (r, after) => {
      probes.push(after);
      return pulse(turn.tx, 1, turn.run, r.tag, after);
    },
  };
  const active = await step(
    {
      token: "123456:fixture",
      user: "42",
      person: "owner",
      session: "sample",
      topic: 4,
      memory: true,
      media: true,
      commentary,
    },
    state,
    async (next) => {
      state = next;
    },
    api,
    pi,
    () => now,
    undefined,
    {
      before: async () => {},
      arm: async () => {
        arms++;
      },
      settle: () => {},
    },
  );
  assert.ok(active);
  now += 3000;
  await active.poll();
  now += 12000;
  await active.poll();
  turn.finish();
  await active.poll();
  assert.equal(arms, 0);
  assert.equal(request.tag, "Telegram 123456/7");
  assert.deepEqual(finals, ["Done"]);
  assert.doesNotMatch(
    JSON.stringify(state),
    /progress\.|Source only|screenshot|image reference/i,
  );
  return { posts, probes, state };
}
test("verified Reply, UTF-16 selection and captioned photo deliver only the signed public update before the final", async () => {
  for (const extra of [
    { reply_to_message: parent },
    { reply_to_message: parent, quote: { text: "Source", position: 3 } },
    { reply_to_message: { ...parent, from: ownerMessage.from } },
    photo,
    { ...photo, reply_to_message: parent },
  ]) {
    const { posts, state } = await commentaryTurn(extra);
    assert.deepEqual(posts, [["Review in progress.", true]]);
    assert.deepEqual(state.updates, { reserved: 1, confirmed: 1 });
  }
});
test("unverified replies and unsupported media do not request public text; privacy and opt-outs still win", async () => {
  const reply = { reply_to_message: parent };
  for (const extra of [
    { ...reply, external_reply: {} },
    { ...reply, quote: { text: "Source", position: 2 } },
    ...[
      { message_thread_id: 3 },
      { date: 12 },
      { has_protected_content: true },
      { from: { id: 13, is_bot: false } },
      { forward_origin: {} },
      { via_bot: {} },
    ].map((p) => ({ reply_to_message: { ...parent, ...p } })),
    { ...photo, caption: "  " },
    { ...photo, caption: "a".repeat(1025) },
    { ...photo, has_protected_content: true },
    { ...reply, has_protected_content: true },
    { ...photo, media_group_id: "group" },
    { ...photo, via_bot: {} },
    { ...photo, external_reply: {} },
    {
      document: { file_name: "example.txt", file_size: 20, file_id: "doc" },
      caption: "Check",
    },
  ]) {
    const { posts, probes } = await commentaryTurn(extra);
    assert.deepEqual(posts, []);
    assert.ok(probes.every((v) => v === undefined));
  }
  for (const extra of [reply, photo]) {
    for (const options of [
      { muted: true },
      { commentary: false },
      { privateMain: async () => "different" },
    ])
      assert.deepEqual((await commentaryTurn(extra, options)).posts, []);
  }
});
