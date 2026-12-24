import { channel } from "node:diagnostics_channel";
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { step } from "./bridge.ts";
import { journal, validate, offerPairing } from "./service.ts";
import { transport, split } from "./transport.ts";
const cfg = {
  token: "123456:" + "x".repeat(35),
  person: "12345678-1234-1234-1234-123456789012",
  session: "12345678-0000-0000-0000-123456789012",
  user: "42",
};
const message = {
  chat: { id: 42, type: "private" },
  from: { id: 42, is_bot: false },
  date: 101,
  text: "hello",
};
const update = { update_id: 101, message };
test("deny untrusted inputs and pre-binding updates before calling Pi", async () => {
  for (const delta of [
    { chat: { id: 42, type: "group" } },
    { from: { id: 41, is_bot: false } },
    { from: { id: 42, is_bot: true } },
    { chat: { id: 3, type: "private" } },
    { message_thread_id: 2 },
    { forward_origin: {} },
    { date: 98 },
    { text: "" },
  ]) {
    let state = { since: 99, offset: 0 };
    await step(
      cfg,
      state,
      async (s) => {
        state = s;
      },
      { next: async () => ({ ...update, message: { ...message, ...delta } }) },
      {},
    );
    assert.equal(state.offset, 102);
  }
});
test("reopen checkpoint after submission: no second Pi input or saved content", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "pi-telegram-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const first = await journal(dir, cfg);
  await first.save({ since: 99, offset: 0 });
  const inputs = [],
    sent = [];
  const pi = {
    main: async () => "1",
    send: async (req) => inputs.push(req),
    inspect: async () => ({ kind: "reply", text: "result", present: false }),
  };
  const api = {
    next: async (offset) => (offset > 101 ? undefined : update),
    send: async (text) => sent.push(text),
  };
  await step(cfg, await first.read(), first.save, api, pi);
  const persisted = await readFile(join(dir, (await readdir(dir))[0]), "utf8");
  assert.ok(
    !persisted.includes(message.text) && !persisted.includes(cfg.token),
  );
  const second = await journal(dir, cfg);
  const pending = await step(cfg, await second.read(), second.save, api, pi);
  await pending.poll();
  await step(cfg, await second.read(), second.save, api, pi);
  assert.equal(inputs.length, 1);
  assert.deepEqual(sent, ["result"]);
  assert.equal((await second.read()).offset, 102);
});
test("verify bot identity, refuse an existing webhook and redact network failures", async () => {
  const calls = [];
  const ctl = new AbortController();
  const api = transport(cfg, ctl.signal, async (url, init) => {
    calls.push(url.split("/").at(-1));
    assert.equal(init.redirect, "error");
    return Response.json({
      ok: true,
      result:
        calls.length === 1
          ? { id: 123456, is_bot: true }
          : { url: "https://example.org" },
    });
  });
  await assert.rejects(api.verify(), /409/);
  assert.deepEqual(calls, ["getMe", "getWebhookInfo"]);
  const offline = transport(cfg, ctl.signal, async () => {
    throw Error(cfg.token);
  });
  await assert.rejects(offline.next(0), (e) => !String(e).includes(cfg.token));
});
test("explicit topic, text chunk boundaries and no Markdown formatting", async () => {
  const calls = [];
  const api = transport(
    { ...cfg, topic: 17 },
    new AbortController().signal,
    async (url, init) => {
      calls.push(JSON.parse(init.body));
      return Response.json({ ok: true, result: { message_id: calls.length } });
    },
  );
  const text = "x".repeat(3999) + "🦊 **hi**";
  await api.send(text);
  assert.equal(calls.length, 2);
  assert.equal(calls.map((x) => x.text).join(""), text);
  assert.ok(split(text).every((x) => x.isWellFormed()));
  assert.equal(calls[0].message_thread_id, 17);
  assert.equal(calls[0].parse_mode, undefined);
});
test("reject duplicate consumers, ambiguous targets and invalid topic IDs", () => {
  assert.equal(validate([cfg]).length, 1);
  assert.throws(() => validate([cfg, cfg]));
  assert.throws(() => validate([{ ...cfg, topic: 0 }]));
  assert.throws(() => validate([{ ...cfg, user: "*" }]));
});
test("do not replay an ambiguous outbound failure", async () => {
  let state = { offset: 0, since: 1 };
  const api = {
    next: async () => update,
    send: async () => {
      throw Error("network error");
    },
  };
  const pending = await step(
    cfg,
    state,
    async (s) => {
      state = s;
    },
    api,
    {
      main: async () => "1",
      send: async () => {},
      inspect: async () => ({ kind: "reply", text: "demo", present: false }),
    },
  );
  await assert.rejects(pending.poll(), /network error/);
  assert.equal(state.offset, 102);
  assert.equal(state.pending, undefined);
});

test(
  "service reads private config, polls, dispatches and cancels gracefully",
  { timeout: 5000 },
  async (t) => {
    const { writeFile } = await import("node:fs/promises");
    const { run } = await import("./service.ts");
    const dir = await mkdtemp(join(tmpdir(), "pi-telegram-service-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    await writeFile(join(dir, "bots.json"), JSON.stringify([cfg]), {
      mode: 0o600,
    });
    const controller = new AbortController(),
      seen = [];
    const outputs = [];
    const calls = [];
    const http = async (url, opts) => {
      const method = url.split("/").at(-1);
      calls.push(method);
      let result;
      if (method === "getMe") result = { is_bot: true, id: 123456 };
      if (method === "getWebhookInfo") result = { url: "" };
      if (method === "getUpdates")
        result = [
          {
            ...update,
            message: { ...message, date: Math.floor(Date.now() / 1000) + 2 },
          },
        ];
      if (method === "sendMessage") {
        outputs.push(JSON.parse(opts.body));
        result = {};
        controller.abort();
      }
      return Response.json({ ok: true, result });
    };
    await run(
      dir,
      controller.signal,
      () => ({
        main: async () => "1",
        send: async (r) => seen.push(r),
        inspect: async () => ({ kind: "reply", present: false, text: "ok" }),
      }),
      http,
    );
    assert.deepEqual(calls, [
      "getMe",
      "getWebhookInfo",
      "setMyCommands",
      "getUpdates",
      "sendChatAction",
      "sendMessage",
    ]);
    assert.equal(seen[0].text, "hello");
    assert.equal(outputs[0].text, "ok");
  },
);
import { format } from "./format.ts";
test("native entities use UTF-16, leave markup inside code and HTML alone", () => {
  const out = format("🦊 **ok** `a<b`\n```ts\n**raw**\n```");
  assert.equal(out.text, "🦊 ok a<b\n**raw**\n");
  assert.deepEqual(
    out.entities.map((e) => [e.type, e.offset, e.length]),
    [
      ["bold", 3, 2],
      ["code", 6, 3],
      ["pre", 10, 8],
    ],
  );
});
test("Telegram rejection retries as plain text without quoting the message", async () => {
  const calls = [];
  const api = transport(cfg, new AbortController().signal, async (_, init) => {
    calls.push(JSON.parse(init.body));
    return Response.json(
      calls.length === 1
        ? { ok: false, error_code: 400 }
        : { ok: true, result: { message_id: 20 } },
    );
  });
  await api.send("**ok**", true, "main", 12);
  assert.equal(calls[0].entities[0].type, "bold");
  assert.equal(calls[1].text, "**ok**");
  assert.equal(calls[1].reply_parameters, undefined);
  assert.ok(calls[1].disable_notification);
});
test("batch only adjacent authorized short messages and pin the batch across retries", async () => {
  for (const delta of [
    { date: 104 },
    { text: "/start" },
    { forward_origin: {} },
    { from: { id: 9, is_bot: false } },
    { message_thread_id: 1 },
    { reply_to_message: {} },
    { text: "a".repeat(513) },
  ]) {
    let state = { since: 99, offset: 0 };
    const sent = [],
      inputs = [];
    const following = [
      {
        update_id: 102,
        message: { ...message, message_id: 12, text: "again" },
      },
      { update_id: 103, message: { ...message, ...delta } },
    ];
    const api = {
      next: async () => ({ ...update, following }),
      send: async (...args) => sent.push(args),
    };
    const pi = {
      main: async () => "main",
      send: async (r) => inputs.push(r.text),
      inspect: async () => ({ kind: "reply", text: "answer", present: false }),
    };
    const save = async (s) => {
      state = s;
    };
    await step(cfg, state, save, api, pi);
    assert.equal(state.pending.last, 102);
    following[1].message = message;
    const run = await step(cfg, state, save, api, pi);
    await run.poll();
    assert.deepEqual(inputs, ["hello\nagain"]);
    assert.equal(sent[0].length, 3);
    assert.equal(state.offset, 103);
  }
});

test("only a live verified memory-enabled listener offers its own session and person", () => {
  let verified = false;
  const request = (session = cfg.session, person = cfg.person) => {
    const matches = [];
    channel("forge.telegram.memory.v1").publish({ session, person, matches });
    return matches;
  };
  const stop = offerPairing({ ...cfg, memory: true }, () => verified);
  const disabled = offerPairing(cfg, () => true);
  try {
    assert.deepEqual(request(), []);
    verified = true;
    assert.deepEqual(request("other"), []);
    assert.deepEqual(request(cfg.session, "other"), []);
    assert.deepEqual(request(), ["123456:42"]);
    verified = false;
    assert.deepEqual(request(), []);
  } finally {
    stop();
    disabled();
  }
  verified = true;
  assert.deepEqual(request(), []);
});
import { applyMemoryDefault } from "./service.ts";
test("memory default only applies to the selected account and preserves explicit overrides", async (t) => {
  const fs = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await fs.mkdtemp(join(tmpdir(), "memory-policy-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = join(dir, "memory-default.json");
  const same = { person: "owner", user: "fixture" };
  const rows = [
    same,
    { ...same, memory: false },
    { ...same, person: "guest" },
    { ...same, user: "other" },
    { ...same, memory: true },
  ];
  const read = () => applyMemoryDefault(dir, rows);
  assert.deepEqual(await read(), rows);
  await fs.writeFile(file, JSON.stringify(same), { mode: 0o600 });
  assert.deepEqual(
    (await read()).map((r) => r.memory),
    [true, false, undefined, undefined, true],
  );
  await fs.chmod(file, 0o644);
  assert.deepEqual(await read(), rows);
  await fs.chmod(file, 0o600);
  await fs.writeFile(file, "{");
  assert.deepEqual(await read(), rows);
});
