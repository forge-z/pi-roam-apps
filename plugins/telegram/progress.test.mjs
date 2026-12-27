import { test } from "node:test";
import assert from "node:assert/strict";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import {
  AssistantEntry,
  ToolResultEntry,
  ResetEntry,
} from "@earendil-works/pi-roam/v1";
import { summarize, notice, minute } from "./progress.ts";
import { transport } from "./transport.ts";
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
  const sent = [],
    removed = [];
  const api = {
    progress: async (text, id) => {
      sent.push([text, true, id]);
      return id ?? 81;
    },
    clearProgress: async (id) => {
      removed.push(id);
    },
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
    removed,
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
test("one minute cadence, single milestone across reopen, then normal delivery beyond fifteen minutes", async () => {
  const h = setup();
  let turn = await h.start();
  h.advance(48000);
  await turn.poll();
  assert.equal(h.sent.length, 0);
  h.advance(12000);
  await turn.poll();
  assert.match(h.sent[0][0], /1 min.*ferramentas: 1.*Erros: 1/);
  assert.equal(h.sent[0][1], true);
  h.advance(48000);
  await turn.poll();
  assert.equal(h.sent.length, 1);
  h.advance(12000);
  await turn.poll();
  assert.equal(h.sent.length, 2);
  assert.equal(h.sent[1][2], 81);
  h.stage("PR #23 publicado.");
  h.advance(12000);
  await turn.poll();
  assert.match(h.sent[2][0], /PR/);
  assert.doesNotMatch(JSON.stringify(h.read()), /sample|publicado|Final/);
  turn = await h.start();
  h.advance(12000);
  await turn.poll();
  assert.equal(h.sent.length, 3);
  assert.equal(h.dispatches(), 1);
  h.advance(15 * minute);
  h.finish();
  assert.equal(await turn.poll(), true);
  assert.deepEqual(h.removed, [81]);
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
  h.api.progress = async () => {
    if (++attempts === 1) throw Error("uncertain");
    return 9;
  };
  let t = await h.start();
  h.advance(2 * minute);
  await t.poll();
  t = await h.start();
  h.advance(6 * minute);
  await t.poll();
  assert.equal(attempts, 1);
  h.finish();
  await t.poll();
  assert.equal(h.sent[0][0], "Final");
});
test("one temporary Telegram message across recovery, cleanup targets only its confirmed id", async () => {
  const calls = [];
  const h = setup();
  const api = transport(
    { user: "42", topic: 5, token: "test" },
    new AbortController().signal,
    async (url, init) => {
      const method = url.split("/").at(-1);
      calls.push([method, JSON.parse(init.body)]);
      return Response.json({
        ok: true,
        result: {
          message_id: method === "editMessageText" ? 81 : 80 + calls.length,
        },
      });
    },
  );
  Object.assign(h.api, {
    progress: api.progress,
    clearProgress: api.clearProgress,
    send: api.send,
  });
  let t = await h.start();
  h.advance(2 * minute);
  await t.poll();
  assert.equal(h.read().pending.progressId, 81);
  t = await h.start();
  h.advance(5 * minute);
  await t.poll();
  h.stage("Aguardando sua confirmação.");
  h.advance(12000);
  await t.poll();
  h.finish();
  await t.poll();
  assert.deepEqual(
    calls.map(([method]) => method),
    [
      "sendMessage",
      "editMessageText",
      "sendMessage",
      "sendMessage",
      "deleteMessage",
    ],
  );
  assert.equal(calls[0][1].message_thread_id, 5);
  assert.equal(calls[0][1].disable_notification, true);
  assert.equal(calls[1][1].message_id, 81);
  assert.deepEqual(calls[4][1], { chat_id: "42", message_id: 81 });
  assert.equal(calls[3][1].text, "Final");
  assert.deepEqual(h.read().edits, { attempted: 1, confirmed: 1 });
  assert.equal(h.read().pending, undefined);
});
test("one cleanup on timeout, supersession, suppression and recovery expiry", async () => {
  for (const mode of ["timeout", "skip", "empty", "expired"]) {
    const h = setup(),
      t = await h.start();
    h.advance(2 * minute);
    await t.poll();
    if (mode === "timeout" || mode === "expired") h.advance(60 * minute);
    else
      h.pi.inspect = async () =>
        mode === "skip" ? { kind: "skip" } : { kind: "reply", text: " " };
    if (mode === "expired") await h.start();
    else await t.poll();
    assert.deepEqual(h.removed, [81]);
    assert.equal(h.read().pending, undefined);
  }
});
test("failed edits never create replacement messages; deletion failure cannot swallow the final reply", async () => {
  const h = setup();
  const t = await h.start();
  h.advance(2 * minute);
  await t.poll();
  let edits = 0;
  const api = transport(
    { user: "42", token: "test" },
    new AbortController().signal,
    async (url) => {
      edits++;
      assert.ok(url.endsWith("/editMessageText"));
      return Response.json({ ok: false, error_code: 400 });
    },
  );
  h.api.progress = api.progress;
  h.api.clearProgress = async () => {
    throw Error("unavailable");
  };
  h.advance(5 * minute);
  await t.poll();
  assert.equal(edits, 1);
  h.finish();
  await t.poll();
  assert.deepEqual(h.sent.at(-1), ["Final", false, "main"]);
  assert.equal(h.read().delivery, "sent");
});
test("a failed final delivery still clears only the temporary status", async () => {
  const h = setup();
  const t = await h.start();
  h.advance(2 * minute);
  await t.poll();
  h.finish();
  h.api.send = async () => {
    assert.deepEqual(h.removed, []);
    throw Error("delivery failed");
  };
  await assert.rejects(t.poll(), /delivery failed/);
  assert.deepEqual(h.removed, [81]);
  assert.equal(h.read().delivery, "send-failed");
});
test("every minute uses one temporary message; milestones, recovery and missed polls do not shift the clock", async () => {
  const h = setup();
  let turn = await h.start();
  for (let tick = 1; tick <= 20; tick++) {
    h.advance(12000);
    if (tick === 9) h.stage("PR #23 publicado.");
    if (tick === 12) turn = await h.start();
    await turn.poll();
  }
  assert.deepEqual(
    h.sent.map(([s]) => s.match(/^🔄 (\d+) min/)?.[1] ?? "PR"),
    ["1", "PR", "2", "3", "4"],
  );
  assert.deepEqual(
    h.sent.map(([, , id]) => id),
    [undefined, undefined, 81, 81, 81],
  );
  h.advance(4 * minute + 2500);
  await turn.poll();
  assert.equal(h.sent.length, 6);
  assert.match(h.sent.at(-1)[0], /8 min/);
  h.advance(12000);
  await turn.poll();
  assert.equal(h.sent.length, 6);
  h.finish();
  await turn.poll();
  assert.deepEqual(h.removed, [81]);
});

test("an uncertain edit is counted, never replaced or marked confirmed", async () => {
  const h = setup(),
    t = await h.start();
  h.advance(minute);
  await t.poll();
  h.api.progress = async () => {
    throw Error("uncertain");
  };
  h.advance(minute);
  await t.poll();
  h.finish();
  await t.poll();
  assert.deepEqual(h.read().edits, { attempted: 1, confirmed: 0 });
  assert.equal(h.sent.length, 2);
  assert.equal(h.sent[1][0], "Final");
});

test("private commentary: silent, bounded, reserved once and independent of the final", async () => {
  const h = setup({ commentary: true });
  const updates = [];
  h.pi.progress = async (_, after) => ({
    matched: true,
    tools: 1,
    reads: 1,
    changes: 0,
    errors: 0,
    event: 0,
    stage: "none",
    ...(after !== undefined
      ? { update: { event: after + 1, text: "Public update " + (after + 1) } }
      : {}),
  });
  h.api.completion = async (text, silent) => {
    assert.equal(silent, true);
    assert.equal(h.read().pending.updateCount, updates.length + 1);
    updates.push(text);
    if (updates.length === 1) throw Error("uncertain");
  };
  const t = await h.start();
  h.advance(3000);
  await t.poll();
  for (let i = 0; i < 6; i++) {
    h.advance(12000);
    await t.poll();
  }
  assert.deepEqual(updates, [
    "Public update 1",
    "Public update 2",
    "Public update 3",
    "Public update 4",
  ]);
  assert.doesNotMatch(JSON.stringify(h.read()), /Public update/);
  assert.equal(h.sent.length, 1);
  assert.match(h.sent[0][0], /1 min/);
  h.finish();
  await t.poll();
  assert.deepEqual(h.sent.at(-1), ["Final", false, "main"]);
  assert.deepEqual(h.removed, [81]);
  assert.deepEqual(h.read().updates, { reserved: 4, confirmed: 3 });
});
test("no commentary on opt-out, recovery, changed proof or access, mute or quiet hours", async () => {
  for (const mode of [
    "off",
    "progress",
    "recovery",
    "changed",
    "private",
    "mute",
    "quiet",
    "unmatched",
  ]) {
    const h = setup(
      {
        commentary: mode !== "off",
        progress: mode !== "progress",
        ...(mode === "quiet"
          ? { quiet: { start: 23, end: 6, zone: "UTC" } }
          : {}),
      },
      mode === "mute",
    );
    let calls = 0,
      attempts = 0;
    h.api.completion = async () => {
      attempts++;
    };
    h.pi.progress = async () => ({
      matched: mode !== "unmatched",
      event: 0,
      update: {
        event: 2,
        text: mode === "changed" ? String(++calls) : "Public note.",
      },
    });
    if (mode === "private") h.pi.privateMain = async () => "different";
    let t = await h.start();
    if (mode === "recovery") t = await h.start();
    h.advance(12000);
    await t.poll();
    assert.equal(attempts, 0, mode);
    h.finish();
    await t.poll();
    assert.equal(h.sent.at(-1)[0], "Final");
  }
});
