import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { viewPath } from "../plugins/browser/wire.ts";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  builtInPlugin,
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
import { Tools as Ask, Panel } from "../plugins/ask/contract.ts";
import { BrowserToolsKind as Browser } from "../plugins/browser/contract.ts";
import { BrowserTools, BrowserView, Setup } from "../plugins/browser/own.ts";
import { Desk, Tools as Office } from "../plugins/office/contract.ts";

const plugins = ["ask", "browser", "office"].map((slug) =>
  fileURLToPath(new URL(`../plugins/${slug}/`, import.meta.url)),
);

test(
  "Disable here withdraws Ask, Browser and Office locally; Enable restores access, not a handback",
  { timeout: 90000 },
  async (t) => {
    const server = await testServer(
      { plugins: [...plugins, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h;
    t.after(async () => {
      try {
        await h?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    h = await testHarness(
      server,
      {
        plugins: [...plugins, builtInPlugin("environments")],
        settings: "agent thing",
      },
      ctx,
    );
    const { session } = h;
    const { pi } = await thingsStore(server.host, ctx);
    const admin = await owner(server, ctx);
    const client = await server.client(admin, ctx);
    const run = async (code) => {
      h.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("Done.")]),
      ]);
      assert.equal((await h.ask("Synthetic check", ctx)).status, "done");
      const result = h.results().at(-1);
      assert.equal(result.isError, false, result.text);
      return result.text.trim();
    };
    const probe = () =>
      run(
        `return ["forge__ask__tools__choose", "forge__browser__tools__snapshot", "forge__office__tools__document"].map(k => k in tools).join(",")`,
      );
    await client.root(async (root) => {
      const global = await root.get(Workspace, { workspace: pi });
      const { workspace: project } = await global.makeWorkspace(
        { kind: Project.name, name: "Example", input: { folder: server.home } },
        root,
      );
      await global.moveWorkspace({ workspace: h.workspace, to: project }, root);
      const chat = await root.get(Workspace, { workspace: h.workspace });
      const parent = await root.get(Workspace, { workspace: project });
      async function seed(kind) {
        const list = await root.get(ThingsList, {
          workspace: session,
          kind: kind.name,
          from: "",
        });
        const { rows } = await until(
          list.list,
          (v) => v.rows.some((r) => r.from === pi && !r.hidden),
          within("inherited seed", ctx),
        );
        const { thing } = rows.find((r) => r.from === pi);
        await h.held(
          thing,
          (entry) => entry.granted.has("use"),
          within("agent use", ctx),
        );
        return thing;
      }
      const ask = await seed(Ask),
        browser = await seed(Browser),
        office = await seed(Office);
      const desk = await root.get(Desk, { session });
      const list = () => desk.panel({ action: "list" }, root);
      const lock = await desk.panel(
        { action: "take", revision: (await list()).revision },
        root,
      );
      assert.ok(lock.taken);
      const view = await root.get(BrowserView, { session });
      const setup = await root.get(Setup, { session });
      assert.ok((await view.attach({}, root)).url);
      // A synthetic browser sign-in for the loopback socket (not the test client's sign-in).
      const { url } = await server.host.root(async (c) => {
        const auth = await c.get(SignIns, {});
        const { person, name } = admin;
        const { signIn } = await auth.issue(
          {
            person,
            name,
            provider: "test",
            subject: person,
            label: "test",
            kind: "browser",
          },
          c,
        );
        return auth.urlToken({ signIn, path: viewPath(session) }, c);
      }, ctx);
      const socket = new WebSocket(
        new URL(url, `ws://127.0.0.1:${server.port}`),
      );
      t.after(() => socket.close());
      const closed = new Promise((resolve) => (socket.onclose = resolve));
      const first = await Promise.race([
        new Promise(
          (resolve) => (socket.onmessage = (e) => resolve(JSON.parse(e.data))),
        ),
        closed,
      ]);
      assert.equal(first.type, "state");
      const panel = await root.get(Panel, { session });
      const answer = run(
        `return await tools.forge__ask__tools__choose({question:"Format?",choices:["Table","List"],language:"en"})`,
      );
      const pending = await until(
        panel.card,
        Boolean,
        within("pending choice", ctx),
      );
      await chat.hideThing({ thing: ask, shown: false }, root);
      assert.match(await answer, /Unanswered/);
      await until(
        panel.card,
        (v) => v === null,
        within("cancelled choice", ctx),
      );
      assert.equal(await panel.pick({ id: pending.id, index: 0 }, root), false);
      await chat.hideThing({ thing: browser, shown: false }, root);
      await closed;
      await assert.rejects(view.attach({}, root), /disabled/);
      await assert.rejects(setup.status({}, root), /disabled/);
      await parent.hideThing({ thing: office, shown: false }, root);
      await assert.rejects(list(), /disabled/);
      // Existing worker references cannot bypass the guard, even without a new prompt.
      await h.host.root(async (c) => {
        const tools = await c.get(BrowserTools, { session });
        await assert.rejects(tools.may({}, c), /disabled/);
        await assert.rejects(tools.picture({ pick: "example" }, c), /disabled/);
        await assert.rejects(
          tools.act({ do: "login", origin: "https://test.example" }, c),
          /disabled/,
        );
        const workerDesk = await c.get(Desk, { session });
        await assert.rejects(
          workerDesk.document(
            {
              request: { action: "status", format: "docx" },
              root: "synthetic",
            },
            c,
          ),
          /disabled/,
        );
      }, ctx);
      assert.match(await probe(), /false,false,false/);
      // A fresh session elsewhere still has the owner panel and browser access.
      const { workspace: other } = await global.makeWorkspace(
        { kind: SessionWorkspace.name, name: "Other", input: {} },
        root,
      );
      const otherView = await root.get(BrowserView, { session: other });
      const otherDesk = await root.get(Desk, { session: other });
      assert.ok((await otherView.attach({}, root)).url);
      assert.equal(
        (await otherDesk.panel({ action: "list" }, root)).taken,
        false,
      );
      const otherChat = await root.get(Workspace, { workspace: other });
      await otherChat.setShowsThings({ shown: false }, root);
      await assert.rejects(otherView.attach({}, root), /disabled/);
      await assert.rejects(
        otherDesk.panel({ action: "list" }, root),
        /disabled/,
      );
      await parent.hideThing({ thing: office, shown: true }, root);
      await chat.hideThing({ thing: browser, shown: true }, root);
      await chat.hideThing({ thing: ask, shown: true }, root);
      await seed(Ask);
      await seed(Browser);
      await seed(Office);
      assert.match(await probe(), /true,true,true/);
      for (const [kind, thing, tool] of [
        [Office, office, "document"],
        [Browser, browser, "snapshot"],
      ]) {
        const switches = await root.get(kind.contract, {
          workspace: pi,
          thing,
        });
        await switches.switchTool({ tool, on: false }, root);
        const entry = await h.held(thing, () => true, ctx);
        await until(
          entry.ref.disabled,
          (off) => off.includes(tool),
          within("individual switch", ctx),
        );
      }
      assert.match(await probe(), /true,false,false/);
      assert.ok((await view.attach({}, root)).url);
      const restored = await list();
      assert.equal(restored.revision, lock.revision);
      assert.ok(restored.taken);
    }, ctx);
  },
);
