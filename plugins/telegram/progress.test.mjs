import { test } from "node:test";
import assert from "node:assert/strict";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import {
  AssistantEntry,
  ToolResultEntry,
  ResetEntry,
} from "@earendil-works/pi-roam/v1";
import { summarize, notice, minute } from "./progress.ts";
import { step } from "./bridge.ts";
const tag = "Telegram 123456/7";
const user = inputDraft(
  { kind: "plugin", plugin: "forge.telegram", name: tag },
  "sample",
  [],
).entry;
const comment = (text, id = 9) => ({
  id,
  kind: AssistantEntry.kind,
  model: [
    {
      role: "assistant",
      stopReason: "toolUse",
      content: [
        { type: "thinking", thinking: "PR #1 publicado." },
        { type: "text", text },
      ],
    },
  ],
});
const tool = {
  kind: ToolResultEntry.kind,
  model: [
    {
      role: "toolResult",
      isError: true,
      content: [{ type: "text", text: "PR #1 publicado." }],
    },
  ],
};
test("private projection only reports counts and fixed milestone categories, never tool text or reasoning", () => {
  const p = summarize([tool, comment("Draft not published."), user], tag);
  assert.deepEqual(p, {
    matched: true,
    tools: 1,
    reads: 0,
    changes: 0,
    pr: 0,
    errors: 1,
    event: 0,
    stage: "none",
  });
  for (const [line, stage] of [
    ["PR #23 publicado.", "pr"],
    ["Running tests…", "tests"],
    ["Aguardando sua confirmação.", "review"],
  ]) {
    const value = summarize([comment(line), user], tag);
    assert.equal(value.stage, stage);
    if (stage === "pr") assert.match(notice(value, minute, true, true), /#23/);
    assert.equal(value.event, 9);
    assert.ok(!JSON.stringify(value).includes(line));
    assert.ok(notice(value, minute, true, true));
  }
  for (const entries of [
    [tool],
    [{ kind: ResetEntry.kind }, user],
    [
      inputDraft({ kind: "person", person: "other", name: "Test" }, "New", [])
        .entry,
      user,
    ],
    [{ model: [{ role: "user" }] }, user],
  ])
    assert.equal(summarize(entries, tag).matched, false);
  assert.equal(summarize([user], tag + "0").matched, false);
});
function setup(config = {}, muted = false) {
  const cfg = {
    token: "123456:fixture",
    person: "owner",
    user: "42",
    session: "sample",
    ...config,
  };
  const message = {
    chat: { id: 42, type: "private" },
    from: { id: 42, is_bot: false, language_code: "pt-BR" },
    text: "sample",
    date: 100,
  };
  let now = 1,
    state = { since: 1, offset: 0, muted },
    result = { kind: "wait" },
    pulse = summarize([tool, user], tag),
    dispatched = 0;
  const sent = [];
  const api = {
    next: async () => ({ update_id: 7, message }),
    send: async (...args) => sent.push(args),
  };
  const pi = {
    main: async () => "main",
    privateMain: async () => "main",
    send: async () => {
      dispatched++;
    },
    progress: async () => pulse,
    inspect: async () => result,
  };
  return {
    pi,
    api,
    sent,
    dispatches: () => dispatched,
    read: () => state,
    advance: (ms) => (now += ms),
    finish: () => (result = { kind: "reply", text: "Final" }),
    stage: (line) => (pulse = summarize([comment(line), user], tag)),
    start: () =>
      step(
        cfg,
        state,
        async (next) => {
          state = next;
        },
        api,
        pi,
        () => now,
      ),
  };
}
test("two minutes, five minute cadence, single milestone across reopen, then normal delivery beyond fifteen minutes", async () => {
  const h = setup();
  let turn = await h.start();
  h.advance(minute);
  await turn.poll();
  assert.equal(h.sent.length, 0);
  h.advance(minute);
  await turn.poll();
  assert.match(h.sent[0][0], /2 min.*ferramentas: 1.*Erros: 1/);
  assert.equal(h.sent[0][1], true);
  h.advance(4 * minute);
  await turn.poll();
  assert.equal(h.sent.length, 1);
  h.advance(minute);
  await turn.poll();
  assert.equal(h.sent.length, 2);
  h.stage("PR #23 publicado.");
  h.advance(12000);
  await turn.poll();
  assert.match(h.sent[2][0], /PR/);
  assert.doesNotMatch(JSON.stringify(h.read()), /sample|publicado|Final/);
  turn = await h.start();
  h.advance(minute);
  await turn.poll();
  assert.equal(h.sent.length, 3);
  assert.equal(h.dispatches(), 1);
  h.advance(10 * minute);
  h.finish();
  assert.equal(await turn.poll(), true);
  assert.deepEqual(h.sent[3], ["Final", false, "main"]);
});
test("opt-out, mute, quiet hours, mismatched and unavailable private sessions withhold updates", async () => {
  for (const h of [
    setup({ progress: false }),
    setup({}, true),
    setup({ quiet: { start: 23, end: 7, zone: "UTC" } }),
    Object.assign(setup(), { change: true }),
    Object.assign(setup(), { fail: true }),
  ]) {
    if (h.change) h.pi.privateMain = async () => "changed";
    if (h.fail)
      h.pi.progress = async () => {
        throw Error("offline");
      };
    const t = await h.start();
    h.advance(3 * minute);
    await t.poll();
    assert.equal(h.sent.length, 0);
    h.finish();
    await t.poll();
    assert.equal(h.sent.length, 1);
  }
});
test("ambiguous progress delivery is not retried and does not hide final answer", async () => {
  const h = setup();
  let attempts = 0;
  const send = h.api.send;
  h.api.send = async (...args) => {
    if (++attempts === 1) throw Error("uncertain");
    return send(...args);
  };
  let t = await h.start();
  h.advance(2 * minute);
  await t.poll();
  t = await h.start();
  h.advance(minute);
  await t.poll();
  assert.equal(attempts, 1);
  h.finish();
  await t.poll();
  assert.equal(h.sent[0][0], "Final");
});
