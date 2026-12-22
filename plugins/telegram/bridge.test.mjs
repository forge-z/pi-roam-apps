import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { step } from "./bridge.ts";
import { journal, validate } from "./service.ts";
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
      return Response.json({ ok: true, result: {} });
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
      "getUpdates",
      "sendChatAction",
      "sendMessage",
    ]);
    assert.equal(seen[0].text, "hello");
    assert.equal(outputs[0].text, "ok");
  },
);
