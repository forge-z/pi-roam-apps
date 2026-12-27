import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  agentTool,
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
  thingsStore,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { HeldThings } from "@earendil-works/pi-roam/v1/worker/harness";
import { agendaAvailable, agendaCommand } from "../plugins/telegram/agenda.ts";
import {
  available as telegramAllowed,
  Availability,
} from "../plugins/telegram/plugin.ts";
import { adapter } from "../plugins/telegram/pi.ts";
import { Agenda, Tools } from "../plugins/scheduler/contract.ts";

const scheduler = fileURLToPath(
  new URL("../plugins/scheduler/", import.meta.url),
);

test(
  "Disable here hides Scheduler reminders in a chat or project without touching the agenda",
  { timeout: 60000 },
  async (t) => {
    const server = await testServer(
      {
        plugins: [
          scheduler,
          fileURLToPath(new URL("../plugins/telegram/", import.meta.url)),
          TEST_MODEL_PROVIDER,
        ],
      },
      ctx,
    );
    const chats = [];
    t.after(async () => {
      try {
        for (const chat of chats) await chat.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    const store = await thingsStore(server.host, ctx);
    const admin = await owner(server, ctx);
    const client = await server.client(admin, ctx);
    const chat = async () => {
      const h = await testHarness(server, { plugins: [scheduler] }, ctx);
      chats.push(h);
      return h;
    };
    const first = await chat();
    const sibling = await chat();
    const cfg = {
      session: first.session,
      person: admin.person,
      token: "12345:fixture",
      user: "42",
    };
    const pi = adapter(server.host, cfg, ctx);
    const scope = JSON.stringify([
      first.session,
      admin.person,
      "12345",
      "42",
      0,
    ]);
    const agenda = (op, input) => {
      const q = { scope, op, input };
      channel("forge.scheduler.telegram.v1").publish(q);
      return q.result;
    };
    assert.match(
      agenda("manage", { action: "create", text: "Example", when: "1h" }),
      /Created/,
    );
    const saved = agenda("rows");
    await client.root(async (root) => {
      const global = await root.get(Workspace, { workspace: store.pi });
      const list = await root.get(ThingsList, {
        workspace: store.pi,
        kind: Tools.name,
        from: "",
      });
      const {
        rows: [{ thing }],
      } = await until(
        list.list,
        (v) => v.rows.length === 1,
        within("Scheduler seed", root),
      );
      const { workspace: project } = await global.makeWorkspace(
        { kind: Project.name, name: "Sample", input: { folder: server.home } },
        root,
      );
      const move = (h) =>
        global.moveWorkspace({ workspace: h.workspace, to: project }, root);
      await move(first);
      const show = async (workspace, shown) => {
        const place = await root.get(Workspace, { workspace });
        await place.hideThing({ thing, shown }, root);
      };
      const check = async (h, on) => {
        const holding = await h.host.registry(HeldThings, ctx);
        await until(
          holding,
          (v) =>
            !!v &&
            !!v.things
              .get(Tools.name)
              ?.some((r) => r.thing === thing && r.granted.has("use")) === on,
          within("Scheduler use", ctx),
        );
        const code = `return '${agentTool(Tools.name, "reminders")}' in tools ? 'present' : 'absent'`;
        h.respond([
          fauxAssistantMessage([fauxToolCall("codemode", { code })], {
            stopReason: "toolUse",
          }),
          fauxAssistantMessage([fauxText("Done")]),
        ]);
        assert.equal(
          (await h.ask("Check available tools", ctx)).status,
          "done",
        );
        const result = h.results().at(-1);
        assert.equal(result.isError, false, result.text);
        assert.equal(
          result.text.trim().split("\n").at(-1),
          on ? "present" : "absent",
        );
        assert.deepEqual(agenda("rows"), saved);
      };
      await check(first, true);
      const bridge = (s) => server.host.root((r) => telegramAllowed(s, r), ctx);
      const useWorker = () =>
        server.host.root(
          async (r) => (await r.get(Agenda, {})).manage({ action: "list" }, r),
          ctx,
          { principal: { kind: "worker", session: first.session } },
        );
      const marker = await root.get(ThingsList, {
        workspace: store.pi,
        kind: Availability.name,
        from: "",
      });
      const {
        rows: [{ thing: tg }],
      } = await until(
        marker.list,
        (v) => v.rows.length === 1,
        within("Telegram seed", root),
      );
      const target = await root.get(Workspace, { workspace: project });
      assert.ok(await pi.main());
      assert.equal(await bridge(first.session), true);
      await target.hideThing({ thing: tg, shown: false }, root);
      assert.equal(await bridge(first.session), false);
      assert.equal(await bridge(sibling.session), true);
      await assert.rejects(pi.main());
      await target.hideThing({ thing: tg, shown: true }, root);
      assert.ok(await pi.main());
      assert.equal(await agendaAvailable(cfg), true);
      assert.match((await useWorker()).status, /No active/);
      await show(first.workspace, false);
      await assert.rejects(useWorker());
      assert.equal(await agendaAvailable(cfg), false);
      assert.equal(
        await agendaCommand(cfg, pi, 1, "/agenda list"),
        "Scheduler unavailable.",
      );
      await check(first, false);
      await check(sibling, true);
      await show(first.workspace, true);
      assert.equal(await agendaAvailable(cfg), true);
      await check(first, true);
      await show(project, false);
      await check(first, false);
      await check(sibling, true);
      const later = await chat();
      await move(later);
      await check(later, false);
      await show(project, true);
      await check(later, true);
      await check(first, true);
    }, ctx);
  },
);

import { mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openAgenda } from "../plugins/scheduler/core.ts";
import { journal, run } from "../plugins/telegram/service.ts";

function offered(cfg) {
  const offers = [];
  for (const name of [
    "telegram.scheduler",
    "telegram.memory",
    "telegram.private-memory",
    "telegram.reports",
    "goals.telegram",
    "proactive.telegram",
    "exa.telegram",
  ]) {
    const q = {
      session: cfg.session,
      person: cfg.person,
      pin: cfg.token.split(":")[0] + ":" + cfg.user,
      offers: [],
      matches: [],
    };
    channel("forge." + name + ".v1").publish(q);
    if (q.call || q.matches.length || q.offers.length) offers.push(name);
  }
  return offers;
}

test(
  "live pause and resume: only changed bots reconnect; journal and due reminder survive",
  { timeout: 25000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "bridge-"));
    const db = openAgenda(":memory:");
    const ctl = new AbortController();
    let service;
    t.after(async () => {
      ctl.abort();
      await service;
      db.close();
      await rm(dir, { recursive: true, force: true });
    });
    const person = crypto.randomUUID();
    const [a, b, c] = [12345, 23456, 34567].map((id) => ({
      person,
      user: "42",
      session: crypto.randomUUID(),
      token: `${id}:${"x".repeat(32)}`,
      memory: true,
    }));
    const save = async (file) => {
      await writeFile(join(dir, "next"), JSON.stringify(file), { mode: 0o600 });
      await rename(join(dir, "next"), join(dir, "bots.json"));
    };
    await save([a, { ...b, disabled: true }, c]);
    const scope = JSON.stringify([b.session, person, "23456", b.user, 0]);
    const query = (op, input) =>
      db.handle({ op, scope, input }, Date.now() - 120000);
    assert.match(
      query("manage", { action: "create", when: "1m", text: "Queued" }),
      /Created/,
    );
    const j = await journal(dir, b);
    await j.save({
      offset: 12,
      since: 8,
      muted: true,
      delivery: "dispatching",
    });
    const bytes = () => readFile(join(dir, "23456.state.json"));
    const prior = await bytes();
    const polling = new Map(
      [12345, 23456, 34567].map((id) => [id, Promise.withResolvers()]),
    );
    const started = [],
      sent = [];
    const delivered = Promise.withResolvers();
    const http = async (url, { signal, body }) => {
      const id = Number(url.match(/bot(\d+):/)[1]);
      let result = true;
      switch (url.split("/").at(-1)) {
        case "getMe":
          result = { id, is_bot: true };
          break;
        case "getWebhookInfo":
          result = { url: "" };
          break;
        case "getUpdates":
          polling.get(id).resolve({ signal, offset: JSON.parse(body).offset });
          return new Promise((_, reject) =>
            signal.addEventListener("abort", () => reject(signal.reason), {
              once: true,
            }),
          );
        case "sendMessage":
          sent.push([id, JSON.parse(body)]);
          delivered.resolve();
          result = { message_id: 1 };
          break;
      }
      return Response.json({ ok: true, result });
    };
    let blocked;
    service = run(
      dir,
      ctl.signal,
      (cfg) => {
        started.push(cfg.session);
        return { main: async () => "1", privateMain: async () => "1" };
      },
      http,
      async (session) => session !== blocked,
    );
    const first = await polling.get(12345).promise;
    const sibling = await polling.get(34567).promise;
    assert.deepEqual(started, [a.session, c.session]);
    assert.equal(offered(a).length, 7);
    assert.deepEqual(offered(b), []);
    assert.deepEqual(await bytes(), prior);
    assert.equal(query("rows").length, 1);
    assert.deepEqual(sent, []);
    // Wait on the real config reload via the replacement's first poll, not a sleep.
    blocked = a.session;
    await save({
      defaults: [],
      bots: [a, { ...b, disabled: false }, c],
    });
    const resumed = await polling.get(23456).promise;
    await delivered.promise;
    assert.equal(first.signal.aborted, true);
    assert.equal(sibling.signal.aborted, false);
    assert.deepEqual(started, [a.session, c.session, b.session]);
    assert.deepEqual(offered(a), []);
    assert.equal(offered(b).length, 7);
    assert.equal(offered(c).length, 7);
    assert.equal(resumed.offset, 12);
    assert.deepEqual(await bytes(), prior);
    assert.equal(query("rows").length, 0);
    assert.equal(sent.length, 1);
    assert.equal(sent[0][0], 23456);
    assert.match(sent[0][1].text, /Queued/);
    assert.equal(sent[0][1].disable_notification, true);
  },
);
