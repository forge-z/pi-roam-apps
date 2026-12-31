import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import { completion, receipts } from "./continuation.ts";

const tag = "Telegram 123456/7";
function input(id, author, conversationId = 1) {
  return {
    ...inputDraft(author, "fixture", []).entry,
    id,
    conversationId,
    model: [{ role: "user" }],
  };
}
function answer(id, text, conversationId = 1) {
  return {
    kind: AssistantEntry.kind,
    id,
    conversationId,
    model: [
      {
        role: "assistant",
        stopReason: "stop",
        content: [
          { type: "thinking", thinking: "private" },
          { type: "text", text },
        ],
      },
    ],
  };
}
const sub = (value) => ({ type: "submission", value });
function scenario(firstAnswer) {
  const original = {
    type: "input",
    id: 5,
    status: "done",
    conversationId: 1,
    entry: 4,
    answer: firstAnswer,
  };
  const calls = [];
  const main = [
    input(4, { kind: "plugin", plugin: "forge.telegram", name: tag }),
    {
      kind: ToolResultEntry.kind,
      conversationId: 1,
      id: firstAnswer - 1,
      model: [
        {
          role: "toolResult",
          toolName: "codemode",
          isError: false,
          details: { calls },
        },
      ],
    },
    answer(firstAnswer, "Started"),
  ];
  const settings = { main: "1", conversations: new Map() };
  const commits = [[sub(original)]];
  function child(id, name, submission, end, text) {
    const conversation = String(id);
    settings.conversations.set(conversation, { name });
    calls.push({
      name: "pi__subagents__tools__spawn",
      status: "ok",
      subject: { conversation },
    });
    const edge = { id, owner: { conversationId: 1, taskId: id - 1 } };
    const task = {
      id: id + 1,
      owner: id - 1,
      conversationId: 1,
      state: { status: "terminal", outcome: { status: "completed" } },
    };
    const assignment = {
      ...original,
      id: submission,
      entry: id + 2,
      answer: end,
      conversationId: id,
      notify: { taskId: task.id },
    };
    const entries = [
      input(
        assignment.entry,
        { kind: "conversation", main: true, conversation: "1", name: "main" },
        id,
      ),
      answer(end, text, id),
    ];
    commits.push([{ type: "conversation", value: edge }], [sub(assignment)]);
    const author = {
      kind: "subagent",
      name,
      conversation,
      outcome: "answered",
    };
    return { edge, task, assignment, entries, author };
  }
  const inbox = { items: [] };
  const tx = {
    submissionByRequest: () => original,
    entry: (id) => main.find((e) => e.id === id),
    doc: (t) => (t === LiveDoc ? {} : inbox),
  };
  const check = () => {
    const { chain, advance } = receipts(1);
    for (const changes of commits) advance({ changes });
    return completion(tx, settings, 1, tag, chain);
  };
  return { original, calls, main, settings, commits, child, inbox, tx, check };
}
function fixture() {
  const f = scenario(14);
  const { main, original, commits, tx } = f;
  const {
    edge,
    task,
    assignment,
    entries: child,
    author: report,
  } = f.child(10, "helper", 15, 18, "child output");
  main.push(
    input(19, report),
    {
      kind: CompactionEntry.kind,
      id: 20,
      conversationId: 1,
      model: [{ role: "user" }],
    },
    answer(21, "Main answer"),
  );
  const follow = { ...original, id: 22, entry: 19, answer: 21 };
  commits.push([sub(follow), { type: "task", value: task }]);
  Object.assign(tx, {
    conversation: () => edge,
    task: () => task,
    submission: (id) => [assignment, follow].find((s) => s.id === id),
    scanEntries: (q) => ({ items: q.conversationId === 1 ? main : child }),
  });
  return {
    ...f,
    child,
    spawn: f.calls[0],
    report,
    edge,
    task,
    assignment,
    follow,
  };
}
test("only the settled main answer qualifies, including across a native compaction", async () => {
  assert.deepEqual(await fixture().check(), {
    kind: "reply",
    text: "Main answer",
  });
  const f = fixture();
  f.commits.pop();
  f.task.state.status = "sleeping";
  assert.equal((await f.check()).kind, "wait");
});
async function expectSkips(makeFixture, changes) {
  for (const change of changes) {
    const f = makeFixture();
    change(f);
    assert.deepEqual(
      await f.check(),
      { kind: "skip", text: "" },
      String(change),
    );
  }
}
test("missing spawn, actor, atomic receipt, owner edge or settlement closes the route", async () => {
  await expectSkips(fixture, [
    (f) => (f.spawn.subject = undefined),
    (f) => (f.spawn.status = "error"),
    (f) => (f.spawn.subject.conversation = "12"),
    (f) => (f.spawn.name = "other"),
    (f) => (f.main[0].data.author.name = "Telegram 123456/8"),
    (f) => (f.edge.owner.taskId = 8),
    (f) => (f.edge.parent = { conversationId: 1, at: 3 }),
    (f) => (f.task.owner = 12),
    (f) => (f.assignment.notify = undefined),
    (f) => (f.assignment.status = "unanswered"),
    (f) => (f.follow.answer = 14),
    (f) => (f.follow.status = "placed"),
    (f) => f.commits.at(-1).pop(),
    (f) => f.commits.shift(),
    (f) =>
      f.commits.push([{ type: "conversation", value: { ...f.edge, id: 100 } }]),
    (f) => (f.report.outcome = "failed"),
    (f) => (f.report.conversation = "11"),
    (f) => (f.report.kind = "conversation"),
    (f) => (f.settings.conversations.get("10").archived = true),
    (f) => (f.settings.main = "3"),
    (f) => (f.settings.ended = true),
    (f) => (f.child[0].data.author.main = false),
    (f) => (f.child[0].data.author.conversation = "3"),
    (f) => (f.main.at(-1).model[0].stopReason = "length"),
    (f) => (f.main.at(-1).model[0].content[1].text = "raw: child output"),
    (f) => (f.main.at(-1).model[0].content[1].text = "x".repeat(4001)),
    (f) => f.main.push(answer(23, "later")),
    (f) => f.inbox.items.push({}),
    (f) => (f.tx.scanEntries = () => ({ items: f.main, next: {} })),
  ]);
});
test("resets, steers and mixed authors in either conversation never qualify", async () => {
  for (const key of ["main", "child"])
    for (const e of [
      { kind: ResetEntry.kind },
      { kind: "pi.user", model: [{ role: "user" }] },
      input(17, { kind: "person", person: "guest", name: "Guest" }),
      input(17, { kind: "plugin", name: tag, plugin: "other" }),
      input(17, {
        kind: "subagent",
        name: "helper",
        conversation: "10",
        outcome: "answered",
      }),
    ]) {
      const f = fixture();
      f[key].splice(1, 0, {
        ...e,
        id: 17,
        conversationId: key === "main" ? 1 : 10,
      });
      assert.equal((await f.check()).kind, "skip");
    }
});

// One script, deliberately different spawn and report orders. Several reports
// settle to one answer; the others get their own intermediate main turns.
function fanout(count = 7) {
  const f = scenario(110);
  const { original, commits, main, tx } = f;
  const group = Array.from({ length: count }, (_, i) => {
    const id = 10 + i * 10;
    return f.child(id, "worker-" + i, id + 3, 120 + i, "raw " + i);
  });
  const order = count === 7 ? [6, 1, 4, 0, 3, 5, 2] : group.map((_, i) => i);
  for (const [index, i] of order.entries()) {
    const link = group[i];
    const entry = 140 + index * 4;
    // Pair adjacent reports in a single run, except at the end.
    const shared = index % 2 === 0 && index + 1 < count;
    const last = index === count - 1;
    const report = {
      ...original,
      id: entry + 1,
      entry,
      answer: entry + (shared ? 6 : 2),
    };
    link.report = report;
    commits.push([sub(report), { type: "task", value: link.task }]);
    main.push(input(entry, link.author));
    if (!shared)
      main.push(answer(report.answer, last ? "Synthesis" : "Partial"));
  }
  Object.assign(tx, {
    task: (id) => group.find((g) => g.task.id === id)?.task,
    conversation: (id) => group.find((g) => g.edge.id === id)?.edge,
    submission: (id) =>
      group.flatMap((g) => [g.assignment, g.report]).find((s) => s.id === id),
    scanEntries: (q) => ({
      items:
        q.conversationId === 1
          ? main
          : group.find((g) => g.edge.id === q.conversationId)?.entries,
    }),
  });
  return { ...f, group };
}
test("seven fresh children: six reported is not enough; only the final main synthesis qualifies", async () => {
  const f = fanout();
  const last = f.commits.pop();
  const task = last[1].value;
  const final = f.main.splice(-2);
  task.state.status = "sleeping";
  assert.deepEqual(await f.check(), { kind: "wait", text: "" });
  task.state.status = "terminal";
  assert.equal((await f.check()).kind, "skip"); // no atomic report receipt
  f.commits.push(last);
  f.main.push(...final);
  assert.deepEqual(await f.check(), { kind: "reply", text: "Synthesis" });
  assert.equal((await fanout(8).check()).kind, "reply");
  assert.equal((await fanout(9).check()).kind, "skip");
});
test("one stale, mixed, ambiguous or unproven member closes the whole seven-child route", async () => {
  await expectSkips(fanout, [
    (f) => (f.group[5].author.conversation = "999"),
    (f) => (f.group[1].author.kind = "person"),
    (f) => (f.group[3].author.outcome = "failed"),
    (f) => (f.group[1].report.answer = f.group[2].report.answer),
    (f) => (f.group[0].assignment.entry = 3),
    (f) => (f.group[3].entries[0].data.author.conversation = "2"),
    (f) => (f.group[6].task.owner = f.group[1].task.owner),
    (f) => (f.group[5].assignment.notify.taskId = f.group[3].task.id),
    (f) => (f.settings.conversations.get("50").archived = true),
    (f) =>
      f.group[3].entries.push({
        kind: ResetEntry.kind,
        id: 130,
        conversationId: 40,
      }),
    (f) =>
      f.main.splice(
        -2,
        0,
        input(162, { kind: "person", name: "Guest", person: "guest" }),
      ),
    (f) => (f.main.at(-1).model[0].content[1].text = "copy: raw 4"),
    (f) => f.commits.at(-1).push(f.commits.at(-2)[1]),
    (f) => f.commits.at(-3).splice(1),
    (f) => f.commits.push([sub({ ...f.group[4].assignment, id: 999 })]),
    (f) => f.calls.pop(),
    (f) => f.calls.push(f.calls[0]),
    (f) => f.calls.push({ name: "pi__subagents__tools__send", status: "ok" }),
    (f) => {
      // The last spawn was made in a later main turn instead of the original.
      const later = structuredClone(f.main[1]);
      later.id = 165;
      later.model[0].details.calls = [f.calls.pop()];
      f.main.splice(-1, 0, later);
    },
    (f) => (f.calls[4].subject.conversation = "999"),
    (f) => (f.calls[2].status = "error"),
  ]);
});

test("only registered newer tags of the same binding may join; each must bind to its exact input", async () => {
  const { join, advance } = receipts(1, true);
  const owner = tag + " @person:42";
  const next = "Telegram 123456/8 @person:42";
  assert.equal(join(owner, next), false, "no child yet");
  for (const changes of fixture().commits.slice(0, -1)) advance({ changes });
  for (const bad of [
    owner,
    "Telegram 123456/8",
    "Telegram 234567/8 @person:42",
    "Telegram 123456/8 @person:43",
    "not a tag",
  ])
    assert.equal(join(owner, bad), false, bad);
  assert.equal(join(owner, next), true);
  for (const mode of [
    "valid",
    "default",
    "same-id",
    "foreign",
    "unexpected",
    "unbound",
  ]) {
    const f = fixture(),
      group = receipts(1, mode !== "default");
    const tag2 = "Telegram 123456/8";
    for (const changes of f.commits.slice(0, -1)) group.advance({ changes });
    assert.equal(group.join(tag, tag2), mode !== "default");
    const orig = f.tx.submissionByRequest(),
      second = {
        ...orig,
        id: mode === "same-id" ? orig.id : 16,
        entry: 15,
        answer: 17,
      };
    f.tx.submissionByRequest = (_, key) =>
      key.endsWith(":8") && mode !== "unbound" ? second : orig;
    f.main.splice(
      3,
      0,
      input(15, {
        kind: "plugin",
        plugin: mode === "foreign" ? "other" : "forge.telegram",
        name: tag2,
      }),
      answer(17, "Acknowledged"),
    );
    group.advance({ changes: [sub(second)] });
    if (mode === "unexpected")
      group.advance({ changes: [sub({ ...second, id: 23 })] });
    group.advance({ changes: f.commits.at(-1) });
    assert.equal(
      (await completion(f.tx, f.settings, 1, tag, group.chain)).kind,
      mode === "valid" ? "reply" : "skip",
      mode,
    );
  }
});
