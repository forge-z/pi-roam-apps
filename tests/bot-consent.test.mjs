import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { channel } from "node:diagnostics_channel";
import { setTimeout as wait } from "node:timers/promises";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  owner,
  person,
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage as reply } from "@earendil-works/pi-roam/v1/worker";
import { BotControls, BotAccess } from "../plugins/memory/bots.ts";
import { reminders } from "../plugins/telegram/agenda.ts";
const root = fileURLToPath(new URL("../plugins/memory/", import.meta.url));
test(
  "owner-only consent, verified existing/future bots without books, independent slots, Cron context and revocation",
  { timeout: 60000 },
  async (t) => {
    const server = await testServer(
      { plugins: [root, TEST_MODEL_PROVIDER] },
      ctx,
    );
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "guest" }, ctx);
    const all = [];
    const stops = [];
    t.after(async () => {
      for (const stop of stops) await stop();
      for (const h of all) await h.close(ctx);
      await server.close(ctx);
    });
    const make = async () => {
      const h = await testHarness(server, { plugins: [root] }, ctx);
      all.push(h);
      return h;
    };
    const first = await make();
    const call = async (h, action = "get", expected, by = admin) =>
      (await server.client(by, ctx)).root(
        async (c) =>
          (await c.get(BotControls, { session: h.session })).change(
            { action, expected },
            c,
          ),
        ctx,
      );
    const change = async (h, action) =>
      call(h, action, (await call(h)).revision);
    const bind = (h, bot, user = "42") => {
      const stop = new AbortController();
      const cfg = {
        memory: true,
        session: h.session,
        person: admin.person,
        user,
        token: bot + ":fixture",
      };
      const a = { live: true, shared: false, main: "1" };
      const loop = reminders(
        cfg,
        {
          taskState: async () => ({ main: a.main, idle: true }),
          inspect: async () => ({ kind: "reply", text: "test-delivery" }),
          privateMain: async () => {
            if (a.shared) throw Error("shared");
            return a.main;
          },
        },
        {},
        async () => ({}),
        stop.signal,
        () => a.live,
      );
      stops.push(async () => {
        stop.abort();
        await loop;
      });
      return a;
    };
    let n = 0;
    async function send(
      h,
      text,
      bot = "123456",
      user = "42",
      plugin = "forge.telegram",
    ) {
      let seen;
      h.respond([
        (c) => {
          seen = JSON.stringify(c.messages.at(-1));
          return reply("OK");
        },
      ]);
      const opened = await h.harness(ctx);
      const id = await opened.submit(
        undefined,
        {
          text,
          requestId: crypto.randomUUID(),
          author: {
            kind: "plugin",
            plugin,
            name: `Telegram ${bot}/${++n} @${admin.person}:${user}`,
          },
        },
        ctx,
      );
      await (await opened.durable.submission(id, ctx)).wait(ctx);
      return seen;
    }
    await assert.rejects(call(first, "get", undefined, guest));
    await assert.rejects(change(first, "enable"));
    await assert.rejects(
      (await server.client(admin, ctx)).root(
        async (c) =>
          (await c.get(BotAccess, {})).use(
            { main: "1", peer: "", person: admin.person, at: Date.now() },
            c,
          ),
        ctx,
      ),
    );
    const a = bind(first, "123456");
    const before = await call(first);
    assert.equal(before.paired, true);
    assert.equal(before.enabled, false);
    await send(first, "Prefiro inglês");
    assert.equal((await call(first)).count, 0);
    const on = await change(first, "enable");
    assert.equal(on.matches, true);
    await assert.rejects(call(first, "disable", before.revision));
    await wait(5);
    await send(first, "Prefiro inglês");
    assert.equal((await call(first)).count, 1);
    assert.match(await send(first, "Qual meu idioma?"), /English/);
    await send(first, "Prefiro espanhol", "123456", "42", "other.plugin");
    assert.match(await send(first, "Qual meu idioma?"), /English/);
    assert.doesNotMatch(
      await send(first, "Qual meu idioma?", "333333"),
      /English/,
    );
    a.live = false;
    assert.doesNotMatch(await send(first, "Qual meu idioma?"), /English/);
    a.live = true;
    a.shared = true;
    assert.doesNotMatch(await send(first, "Qual meu idioma?"), /English/);
    a.shared = false;
    a.main = "2";
    assert.doesNotMatch(await send(first, "Qual meu idioma?"), /English/);
    a.main = "1";
    const other = await make();
    bind(other, "999999", "84");
    assert.equal((await call(other)).matches, false);
    await send(other, "Prefiro espanhol", "999999", "84");
    assert.equal((await call(other)).count, 0);
    const next = await make();
    bind(next, "654321");
    assert.equal((await call(next)).matches, true);
    assert.doesNotMatch(
      await send(next, "Qual meu idioma?", "654321"),
      /English/,
    );
    assert.match(
      await send(next, "Guarde que a interface usa botões compactos", "654321"),
      /result: saved/,
    );
    assert.match(await send(next, "Onde paramos?", "654321"), /compactos/);
    assert.doesNotMatch(await send(first, "Onde paramos?"), /compactos/);
    const reports = channel("forge.scheduler.telegram.v1");
    const read = (q) => {
      if (
        q.op === "context" &&
        JSON.parse(q.scope)[0] === next.session &&
        q.since > 0
      )
        q.result = q.peek
          ? true
          : [
              {
                task: 1,
                lane: "2",
                tag: "test",
                at: q.since + 1,
                digest: createHash("sha256")
                  .update("test-delivery")
                  .digest("hex"),
              },
            ];
    };
    reports.subscribe(read);
    try {
      assert.match(await send(next, "Detalhes?", "654321"), /test-delivery/);
    } finally {
      reports.unsubscribe(read);
    }
    await change(first, "pause");
    assert.doesNotMatch(await send(first, "Qual meu idioma?"), /English/);
    await change(first, "resume");
    await wait(5);
    assert.match(await send(first, "Qual meu idioma?"), /English/);
    await send(first, "Desativar memória do Telegram");
    assert.equal((await call(first)).paused, false);
    first.respond([reply("OK")]);
    await first.ask("Desativar memória do Telegram", ctx);
    assert.equal((await call(first)).paused, true);
    await change(first, "clear");
    assert.equal((await call(first)).count, 0);
    await change(next, "disable");
    assert.doesNotMatch(
      await send(next, "Onde paramos?", "654321"),
      /compactos/,
    );
    await change(next, "enable");
    await change(next, "erase");
    assert.equal((await call(next)).count, 0);
    assert.equal((await call(first)).enabled, false);
  },
);
