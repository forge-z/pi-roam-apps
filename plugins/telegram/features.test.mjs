import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, stat, readdir, utimes, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { step } from "./bridge.ts";
import { transport } from "./transport.ts";
import { quiet, resolveBindings } from "./options.ts";
import { validate } from "./service.ts";
import { select, cleanup, download } from "./media.ts";
const cfg = {
  user: "42",
  token: "123456:" + "a".repeat(35),
  person: "12345678-1234-1234-1234-123456789012",
  session: "12345678-1234-1234-1234-123456789013",
};
const msg = {
  chat: { type: "private", id: 42 },
  from: { is_bot: false, id: 42 },
  message_id: 3,
  date: 5,
};
function setup(config = {}) {
  const sent = [],
    inputs = [];
  let state = { since: 1, offset: 0 },
    update,
    time = 1,
    result = { kind: "reply", text: "Result" };
  const api = {
    next: async () => update,
    send: async (...args) => sent.push(args),
    controls: async (text, rows, id) => {
      sent.push([text, rows, id]);
      return 3;
    },
    acknowledge: async () => {},
    attachment: async () => "attachment",
  };
  const pi = {
    main: async () => "main",
    inspect: async () => result,
    send: async (r) => inputs.push(r),
  };
  return {
    api,
    inputs,
    pi,
    sent,
    state: () => state,
    advance: (t) => (time += t),
    wait: () => (result = { kind: "wait" }),
    async send(text, extra = {}) {
      update = {
        update_id: state.offset + 1,
        message: { ...msg, text },
        ...extra,
      };
      return step(
        { ...cfg, ...config },
        state,
        async (s) => (state = s),
        api,
        pi,
        () => time,
      );
    },
  };
}
test("commands and authenticated buttons do not use the model; mute persists", async () => {
  const h = setup();
  await h.send("/status");
  assert.match(h.sent[0][0], /Connected/);
  const click = async (label, from = msg.from) => {
    const data = h.sent
      .at(-1)[1]
      .flat()
      .find((b) => b.text === label).callback_data;
    await h.send("", { callback_query: { id: "a", message: msg, from, data } });
  };
  await click("← Menu");
  await click("Tools");
  assert.ok(
    !h.sent
      .at(-1)[1]
      .flat()
      .some((b) => b.text === "Last reply as TXT"),
  );
  await click("Notifications");
  await click("Mute", { ...msg.from, id: 11 });
  assert.ok(!h.state().muted);
  await click("Mute");
  assert.equal(h.sent.at(-1)[2], 3);
  assert.equal(h.inputs.length, 0);
  assert.ok(h.state().muted);
  await (await h.send("hello")).poll();
  assert.equal(h.sent.at(-1)[1], true);
  await h.send("/sound");
  assert.equal(h.state().muted, false);
});
test("reply sound follows quiet hours even after /sound", async () => {
  const h = setup({ quiet: { zone: "UTC", start: 22, end: 7 } });
  await h.send("/sound");
  await (await h.send("night")).poll();
  assert.equal(h.sent.at(-1)[1], true);
  assert.equal(h.state().delivery, "sent-silent");
  h.advance(7 * 3600000);
  await (await h.send("day")).poll();
  assert.equal(h.sent.at(-1)[1], false);
  assert.equal(h.state().delivery, "sent");
});
test("quiet hours observe local time, wrap midnight and reject invalid config", () => {
  const c = { quiet: { zone: "America/Sao_Paulo", start: 22, end: 7 } };
  assert.ok(quiet(c, Date.parse("2026-01-01T02:00Z")));
  assert.ok(!quiet(c, Date.parse("2026-01-01T10:00Z")));
  assert.throws(() => validate([{ ...cfg, media: "true" }]));
  assert.throws(() =>
    validate([{ ...cfg, quiet: { ...c.quiet, zone: "invalid" } }]),
  );
});
test("Docker secret only from allowed names; no mixing tokens", async () => {
  const read = async (name) => {
    assert.equal(name, "pi_telegram_bot");
    return cfg.token + "\n";
  };
  const c = { ...cfg, token: undefined, secret: "pi_telegram_bot" };
  assert.deepEqual(validate(await resolveBindings(JSON.stringify([c]), read)), [
    cfg,
  ]);
  for (const bad of [
    { ...c, secret: "../x" },
    { ...c, token: cfg.token },
  ])
    await assert.rejects(resolveBindings(JSON.stringify([bad]), read));
});
test("confirmed progress, bounded tracking and silent timeout, memory metadata opt-in", async () => {
  const h = setup({ memory: true, progress: true });
  h.api.progress = async (text) => {
    await h.api.send(text, true);
    return 9;
  };
  h.pi.privateMain = async () => "main";
  h.pi.progress = async () => ({
    matched: true,
    tools: 3,
    errors: 0,
    stage: "none",
    event: 0,
  });
  h.wait();
  const pending = await h.send("hello");
  assert.match(h.inputs[0].tag, /@.*:42$/);
  h.advance(121000);
  await pending.poll();
  await pending.poll();
  assert.equal(h.sent.length, 1);
  assert.ok(h.state().pending.progressAt);
  h.advance(3600000);
  assert.ok(await pending.poll());
  assert.equal(h.state().delivery, "timeout");
  assert.ok(h.sent.every((s) => s[1]));
});
test("attachments are gated before download; no memory tag for files", async () => {
  const doc = { file_name: "notes.txt", file_size: 5, file_id: "id" };
  const h = setup({ media: true, memory: true });
  let called = 0;
  h.api.attachment = async () => {
    called++;
    return "data";
  };
  await h.send("", { message: { ...msg, document: doc, forward_origin: {} } });
  await h.send("", {
    message: { ...msg, document: { ...doc, file_size: 6000000 } },
  });
  assert.equal(called, 0);
  await h.send("", { message: { ...msg, document: doc } });
  assert.equal(called, 1);
  assert.ok(!h.inputs[0].tag.includes("@"));
  assert.equal(
    select({ document: { ...doc, file_name: "exec.sh" } }),
    undefined,
  );
});
test("download is bounded and local filenames never trust the sender; expired files removed", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tg-media-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const signal = new AbortController().signal;
  const api = transport(
    { ...cfg, media: true },
    signal,
    async (url) =>
      url.endsWith("getFile")
        ? Response.json({
            ok: true,
            result: { file_path: "documents/file_1.txt" },
          })
        : new Response("hello"),
    dir,
  );
  await api.attachment({
    document: { file_id: "id", file_size: 5, file_name: "../unsafe.txt" },
  });
  const [name] = await readdir(dir);
  assert.match(name, /^[\da-f-]{36}\.txt$/);
  const path = join(dir, name);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  assert.equal(await readFile(path, "utf8"), "hello");
  await utimes(path, 1, 1);
  assert.equal(await cleanup(dir), 0);
  await assert.rejects(
    download(cfg.token, "../secret", signal, async () => {
      throw Error("unexpected");
    }),
  );
  await assert.rejects(
    download(
      cfg.token,
      "photos/file.jpg",
      signal,
      async () => new Response(new Uint8Array(6000000)),
    ),
  );
});
test("file export only for the current conversation and only bot reply text", async () => {
  let form;
  const api = transport(
    cfg,
    new AbortController().signal,
    async (url, opts) => {
      if (url.endsWith("sendDocument")) form = opts.body;
      return Response.json({ ok: true, result: { message_id: 2 } });
    },
  );
  await api.send("hello", false, "main");
  assert.equal(await api.file("other"), false);
  assert.equal(await api.file("main"), true);
  assert.equal(await form.get("document").text(), "hello");
});
test("essential menu edits one message, expires, rejects replay, and closes", async () => {
  const requests = [];
  const api = transport(
    cfg,
    new AbortController().signal,
    async (url, init) => {
      requests.push([url.split("/").at(-1), JSON.parse(init.body)]);
      return Response.json({ ok: true, result: { message_id: 3 } });
    },
  );
  await api.registerCommands();
  assert.deepEqual(
    requests[0][1].commands.map((x) => x.command),
    ["menu"],
  );
  const h = setup();
  Object.assign(h.api, { controls: api.controls, closeMenu: api.closeMenu });
  await h.send("/menu");
  const button = (name) =>
    requests
      .at(-1)[1]
      .reply_markup.inline_keyboard.flat()
      .find((x) => x.text === name).callback_data;
  const click = (data, origin = msg) =>
    h.send("", {
      callback_query: { id: "cb", from: msg.from, message: origin, data },
    });
  const token = button("Tools");
  await click(token, { ...msg, message_id: 7 });
  assert.equal(requests.length, 2);
  await click(token);
  assert.equal(requests.at(-1)[0], "editMessageText");
  assert.equal(requests.at(-1)[1].message_id, 3);
  await click(token);
  assert.match(h.sent.at(-1)[0], /expired/);
  await click(button("Close"));
  assert.equal(requests.at(-1)[0], "deleteMessage");
  await h.send("/menu");
  h.advance(900001);
  await click(button("Status"));
  assert.match(h.sent.at(-1)[0], /expired/);
  assert.equal(h.inputs.length, 0);
});
test("model picker pages and thinking buttons select only through fresh authenticated callbacks", async () => {
  const h = setup();
  let version = 0;
  const models = Array.from({ length: 10 }, (_, i) => ({
    name: "Name " + i,
    id: "model|" + i,
  }));
  let current = { provider: "p", model: "model|0", thinking: "low" };
  const picks = [];
  const pi = {
    models: async (pick) => {
      if (pick) {
        assert.equal(pick.expected, String(version++));
        picks.push(pick);
        current = {
          provider: pick.provider,
          model: pick.model,
          thinking: pick.effort ?? current.thinking,
        };
      }
      return {
        providers: [{ id: "p", name: "Provider", models }],
        levels: ["low", "high"],
        version: String(version),
        current,
      };
    },
  };
  let n = 0;
  const send = async (text, from = msg.from) => {
    const data = text.startsWith("/")
      ? undefined
      : h.sent
          .at(-1)[1]
          .flat()
          .find((x) => x.text === text).callback_data;
    if (data) assert.ok(data.length < 64 && !data.includes("model|"));
    const update = {
      update_id: ++n,
      ...(data
        ? { callback_query: { id: "callback", from, message: msg, data } }
        : { message: { ...msg, text } }),
    };
    h.api.next = async () => update;
    await step(cfg, { offset: n, since: 1 }, async () => {}, h.api, pi);
  };
  await send("/menu");
  await send("Model");
  assert.equal(h.sent.at(-1)[1][0][0].text, "✓ Name 0");
  await send("Next →");
  await send("Name 9", { ...msg.from, id: 88 });
  assert.equal(picks.length, 0);
  await send("Name 9");
  assert.equal(current.model, "model|9");
  await send("Thinking");
  await send("high");
  assert.equal(current.thinking, "high");
  assert.equal(picks.length, 2);
});
test("thinking menu offers only the levels supplied by the native catalog", async () => {
  const { modelPage } = await import("./models.ts");
  const rows = [];
  await modelPage(
    {
      models: async () => ({
        current: { provider: "fixture", model: "example", thinking: "high" },
        version: "one",
        providers: [],
        levels: ["low", "high", "max"],
      }),
    },
    "thinking",
    (...items) => rows.push(...items),
  );
  assert.deepEqual(
    rows.map(([label]) => label),
    ["low", "✓ high", "max", "← Menu"],
  );
});

test("/memory only gives private setup instructions when enabled; no token, model or automatic linking", async () => {
  const off = setup();
  await off.send("/memory");
  assert.match(off.sent[0][0], /disabled/);
  assert.doesNotMatch(off.sent[0][0], /123456/);
  const h = setup({ memory: true });
  await h.send("/memory", {
    message: { ...msg, from: { id: 77, is_bot: false }, text: "/memory" },
  });
  assert.equal(h.sent.length, 0);
  await h.send("/memory");
  assert.match(h.sent[0][0], /Pi Memory: Telegram on/);
  assert.doesNotMatch(h.sent[0][0], /123456|42/);
  assert.ok(!h.sent[0][0].includes(cfg.token));
  assert.ok(!h.sent[0][0].includes(cfg.person));
  assert.equal(h.inputs.length, 0);
});
const zipDoc = {
  file_id: "file",
  file_name: "../../bundle.ZIP",
  file_size: 22,
};
test("ZIP has a separate, explicit per-bot switch in both directions and Status", async () => {
  assert.throws(() => validate([{ ...cfg, zip: "true" }]));
  assert.equal(select({ document: zipDoc }, { media: true }), undefined);
  assert.equal(select({ document: zipDoc }, { zip: true }).ext, "zip");
  assert.equal(
    select({ document: { ...zipDoc, file_name: "item.txt" } }, { zip: true }),
    undefined,
  );
  assert.equal(
    select(
      { document: { ...zipDoc, file_name: "bundle.zip.exe" } },
      { media: true, zip: true },
    ),
    undefined,
  );
  assert.equal(
    select({ document: zipDoc, voice: zipDoc }, { zip: true }),
    undefined,
  );
  const h = setup({ zip: true });
  await h.send("/status");
  assert.match(h.sent[0][0], /Media: Off\nZIP: On/);
});
test("ZIP gate precedes download; private access must also survive the download", async () => {
  for (const mode of [
    "off",
    "other",
    "forward",
    "large",
    "shared",
    "changed",
    "ok",
  ]) {
    const h = setup({
      zip: mode !== "off",
      media: mode === "off",
      memory: true,
    });
    let calls = 0;
    h.pi.privateMain = async () =>
      mode === "shared" || (mode === "changed" && calls) ? "other" : "main";
    h.api.attachment = async () => {
      calls++;
      return "Untrusted archive";
    };
    await h.send("", {
      message: {
        ...msg,
        ...(mode === "other" ? { from: { ...msg.from, id: 11 } } : {}),
        ...(mode === "forward" ? { forward_origin: {} } : {}),
        document: { ...zipDoc, file_size: mode === "large" ? 5242881 : 22 },
        caption: "/start",
      },
    });
    assert.equal(calls, Number(["ok", "changed"].includes(mode)), mode);
    assert.equal(h.inputs.length, Number(mode === "ok"), mode);
    if (mode === "ok") {
      assert.equal(h.inputs[0].zip, true);
      assert.ok(!h.inputs[0].tag.includes("@"));
    }
    if (mode === "off") assert.match(h.sent[0][0], /ZIP reception is disabled/);
  }
});
test("real transport stores one opaque, private ZIP without extracting or trusting its filename", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tg-zip-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bytes = Buffer.alloc(22);
  bytes.writeUInt32LE(0x06054b50);
  let calls = 0;
  const api = (config) =>
    transport(
      { ...cfg, ...config },
      new AbortController().signal,
      async (url) => {
        calls++;
        return url.endsWith("getFile")
          ? Response.json({
              ok: true,
              result: { file_path: "documents/file_1.zip" },
            })
          : new Response(bytes);
      },
      dir,
    );
  const input = { document: zipDoc, caption: "Review only" };
  await assert.rejects(api({ media: true }).attachment(input));
  assert.equal(calls, 0);
  const note = await api({ zip: true }).attachment(input);
  assert.match(note, /untrusted data/);
  assert.match(note, /Review only$/);
  assert.doesNotMatch(note, /bundle/);
  const names = await readdir(dir);
  assert.equal(names.length, 1);
  assert.match(names[0], /^[a-f0-9-]{36}\.zip$/);
  const file = join(dir, names[0]);
  assert.deepEqual(await readFile(file), bytes);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  bytes.fill(0);
  await assert.rejects(api({ zip: true }).attachment(input));
  assert.deepEqual(await readdir(dir), names);
  await utimes(file, 1, 1);
  assert.equal(await cleanup(dir), 0);
});
