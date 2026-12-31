import { tempDir, privateMessage } from "./fixtures.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { followups } from "./follow.ts";
import { step } from "./bridge.ts";
import { transport } from "./transport.ts";
import { checkOptions } from "./options.ts";

function fixture() {
  const cfg = {
    person: "owner",
    session: "session",
    user: "42",
    topic: 5,
    token: "123456:synthetic",
    followups: true,
  };
  const message = privateMessage(5, "fixture", { message_thread_id: 5 });
  const ctl = new AbortController(),
    sent = [],
    history = [];
  const s = {
    state: { offset: 0, since: 1, muted: true },
    at: 1000,
    watch: 0,
    ready: true,
    current: true,
    checks: 0,
    closed: 0,
  };
  const pi = {
    main: async () => "1",
    send: async () => {},
    inspect: async () => ({ kind: "reply", text: "Started" }),
    watch: async () => {
      s.watch++;
      return {
        close: () => s.closed++,
        check: async () => {
          s.checks++;
          return { kind: "reply", text: "Completed" };
        },
      };
    },
  };
  const save = async (x) => {
    s.state = x;
    history.push(x.delivery);
  };
  const api = {
    next: async (n) => (n === 0 ? { message, update_id: 4 } : undefined),
    peek: async () => [],
    send: async () => {},
    completion: async (text, silent) => {
      assert.equal(s.state.delivery, "follow-up dispatching");
      sent.push({ text, silent });
    },
  };
  const make = () =>
    followups(
      cfg,
      pi,
      api,
      save,
      ctl.signal,
      () => s.ready,
      async () => s.current,
      () => s.at,
    );
  const follow = make();
  const run = async (listener = follow) => {
    const p = await step(
      cfg,
      s.state,
      save,
      api,
      pi,
      () => s.at,
      () => {},
      listener,
    );
    if (p) await p.poll();
  };
  return { cfg, ctl, s, pi, message, api, run, follow, make, sent, history };
}
test("one silent completion after durable claim, repeated checks and no replay from journal", async () => {
  const f = fixture();
  await f.run();
  assert.equal(f.s.state.pending, undefined);
  await f.run();
  await f.run();
  await f.run(f.make());
  assert.deepEqual(f.sent, [{ text: "Completed", silent: true }]);
  assert.equal(f.s.checks, 2);
  assert.equal(f.s.closed, 1);
  assert.equal(f.history.at(-1), "follow-up sent");
  assert.doesNotMatch(JSON.stringify(f.s.state), /fixture|Completed|synthetic/);
});
test("only fresh authenticated single plain texts arm a watch; opt-in is a boolean", async () => {
  assert.throws(() => checkOptions({ followups: "true" }));
  for (const mutate of [
    (f) => delete f.cfg.followups,
    (f) => (f.message.forward_origin = {}),
    (f) => (f.message.via_bot = {}),
    (f) => (f.message.from.id = 3),
    (f) => (f.message.message_thread_id = 6),
    (f) => (f.message.chat.type = "group"),
    (f) => (f.message.quote = { text: "quote" }),
    (f) =>
      (f.s.state.pending = {
        update: 4,
        started: 1000,
        conversation: "1",
        tag: "Telegram 123456/4",
      }),
    (f) =>
      (f.api.next = async () => ({
        message: f.message,
        update_id: 4,
        following: [{ message: f.message, update_id: 5 }],
      })),
  ]) {
    const f = fixture();
    mutate(f);
    await f.run();
    assert.equal(f.s.watch, 0, String(mutate));
  }
});
test("cancel on new update, verification or binding drift, timeout, reload, or lost receipt", async () => {
  for (const mutate of [
    (f) => (f.s.current = false),
    (f) => (f.s.ready = false),
    (f) => f.ctl.abort(),
    (f) => (f.s.at += 3600000),
    (f) => (f.cfg.session = "elsewhere"),
    (f) => (f.cfg.person = "guest"),
    (f) => (f.cfg.user = "3"),
    (f) => (f.cfg.topic = 4),
    (f) => (f.cfg.token = "new"),
    (f) => (f.api.next = async (n) => (n < 10 ? { update_id: 9 } : undefined)),
    (f) => (f.api.peek = async () => [{ update_id: 9 }]),
    (f) => (f.s.state.delivery = "send-failed"),
    (f) =>
      (f.api.peek = async () => {
        f.ctl.abort();
        return [];
      }),
    (f) => f.follow.cancel(),
  ]) {
    const f = fixture();
    await f.run();
    mutate(f);
    await f.run();
    await f.run(f.make());
    assert.deepEqual(f.sent, [], String(mutate));
  }
});
test("report overtaking the initial poll can only deliver its separately verified completion", async () => {
  const f = fixture();
  f.pi.inspect = async () => ({ kind: "skip" });
  await f.run();
  assert.equal(f.s.state.delivery, "superseded");
  await f.run();
  assert.deepEqual(f.sent, [{ text: "Completed", silent: true }]);
  assert.equal(f.s.checks, 2);
});
test("revalidate after reservation; an ambiguous send is never repeated", async () => {
  const f = fixture();
  f.pi.watch = async () => ({
    check: async () =>
      f.s.state.delivery === "sent-silent"
        ? { kind: "reply", text: "Completed" }
        : { kind: "skip", text: "" },
    close: () => {},
  });
  await f.run();
  await f.run();
  assert.deepEqual(f.sent, []);
  assert.equal(f.s.state.delivery, "follow-up suppressed");
  const g = fixture();
  let attempts = 0;
  g.api.completion = async () => {
    assert.equal(g.s.state.delivery, "follow-up dispatching");
    attempts++;
    throw Error("uncertain");
  };
  await g.run();
  await assert.rejects(g.run(), /uncertain/);
  assert.equal(g.s.state.delivery, "follow-up uncertain");
  await g.run();
  await g.run(g.make());
  assert.equal(attempts, 1);
});
test("one-shot transport keeps private topic, no retry even on a rate limit", async () => {
  let calls = 0;
  const api = transport(
    fixture().cfg,
    new AbortController().signal,
    async (_, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.message_thread_id, 5);
      assert.equal(body.chat_id, "42");
      assert.ok(body.disable_notification);
      calls++;
      return Response.json({ ok: false, error_code: 429 });
    },
  );
  await assert.rejects(api.completion("answer", true), /429/);
  assert.equal(calls, 1);
});

test(
  "listener rechecks bot and private file before dispatch with the reserved offset",
  { timeout: 8000 },
  async (t) => {
    const { writeFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const { run, journal } = await import("./service.ts");
    const dir = await tempDir(t);
    for (const drift of [false, true]) {
      const { cfg, message, ctl, pi } = fixture();
      cfg.token = (drift ? "123455" : "123456") + ":" + "x".repeat(35);
      cfg.person = crypto.randomUUID();
      cfg.session = crypto.randomUUID();
      const store = await journal(dir, cfg);
      await store.save({ offset: 0, since: 1 });
      const config = async (topic) =>
        writeFile(join(dir, "bots.json"), JSON.stringify([{ ...cfg, topic }]), {
          mode: 0o600,
        });
      await config(5);
      let verifies = 0,
        polls = 0;
      const texts = [];
      const http = async (url, init) => {
        const method = url.split("/").at(-1);
        const body = JSON.parse(init.body);
        let result = true;
        if (method === "getMe") {
          verifies++;
          if (drift && verifies === 2) await config(6);
          result = { id: Number(cfg.token.split(":")[0]), is_bot: true };
        }
        if (method === "getWebhookInfo") result = { url: "" };
        if (method === "getUpdates") {
          if (body.timeout !== 0 && ++polls === 3) ctl.abort();
          result = body.offset === 0 ? [{ message, update_id: 4 }] : [];
        }
        if (method === "sendMessage") {
          assert.equal(body.message_thread_id, 5);
          if (texts.length)
            assert.equal(
              (await store.read()).delivery,
              "follow-up dispatching",
            );
          texts.push(body.text);
          result = { message_id: texts.length };
        }
        return Response.json({ ok: true, result });
      };
      await run(dir, ctl.signal, () => pi, http);
      assert.equal(verifies, 2);
      assert.equal((await store.read()).offset, 5);
      assert.deepEqual(texts, drift ? ["Started"] : ["Started", "Completed"]);
    }
  },
);

test("rounds require opt-in and a private verified input, never restart the original clock", async () => {
  assert.throws(() => checkOptions({ followupRounds: true }));
  assert.throws(() => checkOptions({ followups: true, followupRounds: "yes" }));
  for (const mode of [
    "off",
    "owner",
    "quote",
    "forward",
    "bot",
    "wrong-topic",
    "expired",
    "restart",
  ]) {
    const f = fixture();
    f.cfg.followupRounds = mode !== "off";
    let joined = 0;
    f.pi.watch = async () => ({
      check: async () => ({ kind: "wait", text: "" }),
      extend: async () => {
        joined++;
        return true;
      },
      close() {},
    });
    await f.run();
    await f.run();
    assert.equal(f.s.state.watching, 1000);
    if (mode === "restart") await f.run(f.make());
    else {
      const m = structuredClone(f.message);
      if (mode === "quote") m.quote = { text: "x", position: 0 };
      if (mode === "forward") m.forward_origin = {};
      if (mode === "wrong-topic") m.message_thread_id = 3;
      if (mode === "bot") m.from.is_bot = true;
      if (mode === "expired") f.s.at += 3600000;
      f.api.next = async () => ({ message: m, update_id: 6 });
      await f.run();
    }
    assert.equal(joined, mode === "owner" ? 1 : 0, mode);
    if (mode === "owner") {
      f.api.next = async () => undefined;
      f.s.at = 3601000;
      await f.run();
    }
    assert.equal(f.s.state.issue?.kind, "interrupted", mode);
    assert.deepEqual(f.sent, []);
  }
});

test("only verified status and sound commands keep a pending group; muted follow-up sends once", async () => {
  const f = fixture();
  f.cfg.followupRounds = true;
  await f.run();
  f.api.next = async () => ({
    message: { ...f.message, text: "/quiet" },
    update_id: 5,
  });
  f.api.send = async () => {};
  await f.run();
  f.api.next = async () => undefined;
  await f.run();
  await f.run();
  assert.deepEqual(f.sent, [{ text: "Completed", silent: true }]);
  assert.equal(f.s.state.watching, undefined);
});

test("same-turn synthesis is reserved once, only in place of a skipped direct reply", async () => {
  for (const mode of ["inline", "sent", "changed", "queued"]) {
    const f = fixture();
    if (mode !== "sent") f.pi.inspect = async () => ({ kind: "skip" });
    if (mode === "queued") f.api.peek = async () => [{}];
    let checks = 0;
    f.pi.watch = async () => ({
      close() {},
      check: async () => ({
        kind: ++checks === 2 && mode === "changed" ? "reply" : "inline",
        text: "Synthesis",
      }),
    });
    await f.run();
    await f.run();
    await f.run();
    await f.run(f.make());
    assert.deepEqual(
      f.sent,
      mode === "inline" ? [{ text: "Synthesis", silent: true }] : [],
      mode,
    );
  }
});
