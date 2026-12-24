import assert from "node:assert/strict";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  constant,
  BACKGROUND_CONTEXT as ctx,
} from "@earendil-works/pi-roam/v1";
import {
  owner,
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage as reply,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { openAgenda } from "../plugins/scheduler/core.ts";
import { taskTick, readReports } from "../plugins/telegram/tasks.ts";
import { reminders } from "../plugins/telegram/agenda.ts";
import { offerPairing } from "../plugins/telegram/service.ts";
import { transport } from "../plugins/telegram/transport.ts";
function schedule(db, scope, now, main = "root") {
  const run = (q, at = now) => db.handle({ ...q, scope }, at);
  const receipt = {};
  run({
    op: "manage",
    input: { action: "propose", when: "1m", text: "Check" },
    receipt,
  });
  const row = run({ op: "rows" }).find((x) => x.id === receipt.id);
  assert.ok(
    run({
      op: "enableTask",
      id: row.id,
      snapshot: JSON.stringify(row),
      target: main,
      isolated: true,
    }),
  );
  return row.id;
}
function fixture(db, scope, now, main = "root") {
  const answers = new Map(),
    messages = [];
  let sent = 0;
  const pi = {
    main: async () => main,
    taskState: async () => ({ main, idle: false }),
    launch: async (r) => {
      answers.set(r.id, r);
      return r.id;
    },
    send: async () => assert.fail("no main turn"),
    inspect: async (r) => {
      assert.equal(answers.get(r.lane)?.tag, r.tag);
      return { kind: "reply", text: "Synthetic " + r.tag.split(" ")[2] };
    },
  };
  const run = (q) => db.handle({ ...q, scope }, now);
  const tick = taskTick(
    pi,
    run,
    async (s) => {
      sent++;
      messages.push(s);
    },
    new AbortController().signal,
  );
  return { pi, run, tick, messages, answers };
}
test("busy main, independent occurrences, latest three, retry, next input, wrong main and clear", async (t) => {
  const db = openAgenda(":memory:");
  t.after(() => db.close());
  const now = Date.now();
  const f = fixture(db, "a", now);
  for (let i = 0; i < 4; i++) {
    schedule(db, "a", now - 61000);
    assert.equal(f.run({ op: "claimTask", target: "root" }), null);
    await f.tick(now);
    await f.tick(now + 1);
  }
  assert.equal(f.answers.size, 4);
  assert.equal(f.messages.length, 4);
  const q = { main: "root", turn: "1", at: now + 1, since: 0 };
  const read = (patch = {}, live = true) =>
    readReports({ ...q, ...patch }, f.pi, f.run, () => live);
  assert.equal(await read({ main: "other" }), "");
  assert.equal(await read({ at: now }), "");
  assert.equal(await read({ since: now }), "");
  assert.equal(await read({}, false), "");
  const first = await read();
  assert.deepEqual(
    JSON.parse(first).map((x) => x.task),
    [2, 3, 4],
  );
  assert.equal(await read(), first);
  assert.equal(await read({ turn: "2" }), "");
  assert.equal(db.handle({ op: "context", ...q, scope: "b" }, now).length, 0);
  const inspect = f.pi.inspect;
  f.pi.inspect = async () => ({ kind: "reply", text: "changed" });
  assert.equal(await read(), "");
  f.pi.inspect = inspect;
  f.run({ op: "clearReports" });
  assert.equal(await read(), "");
  schedule(db, "a", now - 61000);
  await f.tick(now);
  await f.tick(now + 1);
  assert.equal(
    db.handle({ op: "context", scope: "a", ...q }, now + 86400000).length,
    0,
  );
});
test("unconfirmed second Telegram chunk is not remembered or retried", async (t) => {
  const db = openAgenda(":memory:");
  t.after(() => db.close());
  const now = Date.now();
  const f = fixture(db, "a", now);
  schedule(db, "a", now - 61000);
  f.pi.inspect = async () => ({ kind: "reply", text: "text".repeat(1500) });
  let n = 0;
  const stop = new AbortController();
  const api = transport({ user: "42", token: "test" }, stop.signal, async () =>
    Response.json({ ok: true, result: ++n === 1 ? { message_id: 1 } : {} }),
  );
  const tick = taskTick(f.pi, f.run, (text) => api.send(text), stop.signal);
  await tick(now);
  await tick(now + 1);
  await tick(now + 2);
  assert.equal(n, 2);
  assert.deepEqual(
    f.run({ op: "context", main: "root", turn: "1", at: now + 4, since: 0 }),
    [],
  );
  assert.match(
    f.run({ op: "manage", input: { action: "history" } }),
    /delivery uncertain/,
  );
});
test(
  "native Memory hook: authorized main gets a confirmed report once, no notebook copy",
  { timeout: 40000 },
  async (t) => {
    const root = fileURLToPath(new URL("../plugins/memory/", import.meta.url));
    const server = await testServer(
      { plugins: [root, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h;
    const db = openAgenda(":memory:");
    const stop = new AbortController();
    let loop, release;
    t.after(async () => {
      stop.abort();
      await loop;
      release?.();
      db.close();
      await h?.close(ctx);
      await server.close(ctx);
    });
    h = await testHarness(server, { plugins: [root] }, ctx);
    const who = await owner(server, ctx);
    const cfg = {
      person: who.person,
      session: h.session,
      user: "42",
      token: "123456:fixture",
      memory: true,
    };
    release = offerPairing(cfg, () => true);
    const code = `const {book}=await tools.forge__memory__book__make({name:'Testing'});await tools.forge__memory__book__remember({book,key:'memory.auto',text:'on:${who.person}',source:'test',expected:''});return {book}`;
    h.respond([
      reply([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
      reply("Created"),
    ]);
    await h.ask("Create a test notebook.", ctx);
    const msg = h.results()[0].text;
    const { book } = JSON.parse(msg.slice(msg.indexOf("{")));
    const held = await h.held(book, (t) => t.granted.has("write"), ctx);
    h.respond([reply("OK")]);
    await h.ask("Ativar memória do Telegram", ctx);
    assert.match(held.ref.data.value, /memory.telegram/);
    const main = "1"; // Root conversation of the native harness.
    const scope = JSON.stringify([
      cfg.session,
      cfg.person,
      "123456",
      cfg.user,
      0,
    ]);
    const now = Date.now();
    const f = fixture(db, scope, now, main);
    schedule(db, scope, now - 61000, main);
    await f.tick(now);
    await f.tick(now + 1);
    loop = reminders(cfg, f.pi, {}, async () => ({}), stop.signal);
    await sleep(20);
    let seen;
    const prompt = async () => {
      h.respond([
        (context) => {
          seen = JSON.stringify(context);
          return reply("OK");
        },
      ]);
      await h.ask("What was the result?", ctx);
      return seen;
    };
    assert.ok((await prompt()).includes("Synthetic #1"), "not injected");
    assert.ok(!(await prompt()).includes("Synthetic #1"));
    assert.doesNotMatch(held.ref.data.value, /Synthetic/);
    const later = Date.now();
    const more = fixture(db, scope, later, main);
    schedule(db, scope, later - 61000, main);
    await more.tick(later);
    await more.tick(later + 1);
    h.respond([reply("OK")]);
    await h.ask("Pi Memory: Telegram off", ctx);
    assert.ok(!(await prompt()).includes("Synthetic #2"));
  },
);
import { launch } from "../plugins/telegram/worker.ts";
import { SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
test(
  "native isolated request: clean transcript, concurrent main and mock MCP-shaped tool",
  { timeout: 30000 },
  async (t) => {
    const dirs = ["../plugins/telegram/", "./fixtures/mock-tools/"].map(
      (path) => fileURLToPath(new URL(path, import.meta.url)),
    );
    const server = await testServer(
      { plugins: [...dirs, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h;
    const start = Promise.withResolvers(),
      release = Promise.withResolvers();
    t.after(async () => {
      release.resolve();
      await h?.close(ctx);
      await server.close(ctx);
    });
    h = await testHarness(server, { plugins: dirs }, ctx);
    h.respond([reply("private-main-only")]);
    await h.ask("initial message", ctx);
    let first, second, interactive;
    h.respond([
      async (c) => {
        first = JSON.stringify(c);
        start.resolve();
        await release.promise;
        return reply(
          [
            fauxToolCall("codemode", {
              code: "return await tools.mcp__fixture__lookup({})",
            }),
          ],
          { stopReason: "toolUse" },
        );
      },
      (c) => {
        interactive = JSON.stringify(c);
        return reply("interactive");
      },
      (c) => {
        second = JSON.stringify(c);
        return reply("scheduled result");
      },
    ]);
    const settings = await h.host.registry(SessionSettings, ctx);
    const override = {
      ...settings.value,
      conversations: new Map([["1", { tools: [] }]]),
    };
    await assert.rejects(
      launch(
        await h.harness(ctx),
        constant(override),
        { main: "1", id: "denied", tag: "test", text: "test" },
        ctx,
      ),
      /Unsupported session overrides/,
    );
    const launched = await launch(
      await h.harness(ctx),
      await h.host.registry(SessionSettings, ctx),
      {
        main: "1",
        id: "fixture-launch",
        tag: "Synthetic background",
        text: "scheduled-only-input",
      },
      ctx,
    );
    assert.notEqual(launched.lane, "1");
    await Promise.race([start.promise, sleep(3000)]);
    assert.ok(first?.includes("scheduled-only-input"));
    assert.ok(!first.includes("private-main-only"));
    try {
      await h.ask("parallel chat", ctx);
      assert.ok(interactive.includes("private-main-only"));
      assert.ok(!interactive.includes("scheduled-only-input"));
    } finally {
      release.resolve();
    }
    const conv = await (
      await h.harness(ctx)
    ).durable.conversation(conversationId(launched.lane), ctx);
    await conv.waitForIdle(ctx);
    assert.ok(second?.includes("mock-tool-answer"), second?.slice(-500));
  },
);

test("all AI schedules accept silent checks without sending or retaining reports, in either mode", async (t) => {
  const db = openAgenda(":memory:");
  t.after(() => db.close());
  const now = Date.now();
  for (const isolated of [false, true])
    for (const [text, status] of [
      [" NOTHING\n", "silent"],
      ["NOTHING", "silent"],
      ["NOTHING.", "answered"],
      ["NOTHING\nPartial check", "answered"],
      ["Check failed", "answered"],
      ["", "unconfirmed"],
      ["Requested summary", "answered"],
    ]) {
      const scope = crypto.randomUUID();
      const run = (q, at = now) => db.handle({ ...q, scope }, at);
      run(
        {
          op: "manage",
          input: {
            action: "propose",
            when: "1m",
            text: "Check a queue. If empty, say no changes.",
          },
        },
        now - 61000,
      );
      const [r] = run({ op: "rows" });
      assert.ok(
        run(
          {
            op: "enableTask",
            id: r.id,
            target: "root",
            snapshot: JSON.stringify(r),
            isolated,
          },
          now - 61000,
        ),
      );
      const sent = [];
      let prompt = "";
      const pi = {
        taskState: async () => ({ main: "root", idle: true }),
        send: async (r) => {
          prompt = r.text;
        },
        launch: async (r) => {
          prompt = r.text;
          return "lane";
        },
        inspect: async () => ({ kind: "reply", text }),
      };
      const tick = taskTick(
        pi,
        run,
        async (s) => sent.push(s),
        new AbortController().signal,
      );
      await tick(now);
      await tick(now + 1);
      await tick(now + 2);
      assert.equal(prompt.includes("exactly NOTHING"), true);
      assert.ok(
        prompt.indexOf("exactly NOTHING") > prompt.indexOf("say no changes"),
      );
      assert.equal(sent.length, status === "silent" ? 0 : 1);
      if (status === "answered") assert.equal(sent[0], text);
      assert.equal(run({ op: "rows", history: true }).events[0].status, status);
      assert.equal(run({ op: "rows" }).length, 0);
      assert.equal(
        run({
          op: "context",
          main: "root",
          at: now + 3,
          since: 0,
          turn: "next",
        }).length,
        isolated && status === "answered" ? 1 : 0,
      );
    }
});
