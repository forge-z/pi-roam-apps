import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  owner,
  testHarness,
  testServer,
  TEST_MODEL_PROVIDER,
  thingsStore,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { Availability as Memory, Book } from "../plugins/memory/contract.ts";
import { BotControls } from "../plugins/memory/bots.ts";
import { Availability as Tasks, Board } from "../plugins/tasks/contract.ts";

const plugins = ["tasks", "memory"].map((name) =>
  fileURLToPath(new URL(`../plugins/${name}/`, import.meta.url)),
);

test(
  "chat and project exclusions withdraw tools, hooks and live content without erasing it",
  { timeout: 60000 },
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
    h = await testHarness(server, { plugins, settings: "agent thing" }, ctx);
    const principal = await owner(server, ctx);
    const store = await thingsStore(server.host, ctx);
    const project = await store.makeWorkspace(
      {
        workspace: store.pi,
        kind: Project.name,
        name: "Sample",
        input: { folder: server.home },
        by: { kind: "person", person: principal.person },
      },
      ctx,
    );
    await store.moveWorkspace(
      { parent: store.pi, workspace: h.workspace, to: project },
      ctx,
    );
    await server.host.root(
      async (root) => {
        const workspace = h.workspace;
        const chat = await root.get(Workspace, { workspace });
        const parent = await root.get(Workspace, { workspace: project });
        const marker = async (kind) => {
          const list = await root.get(ThingsList, {
            workspace,
            kind: kind.name,
            from: "",
          });
          const { rows } = await until(
            list.list,
            (v) => v?.rows.length === 1,
            within(kind.name, ctx),
          );
          const id = rows[0].thing;
          await h.held(
            id,
            (item) => item.granted.has("read"),
            within("marker", ctx),
          );
          return id;
        };
        const tasks = await marker(Tasks),
          memory = await marker(Memory);
        const make = async (where, kind) =>
          where.makeThing({ kind: kind.name, name: "Sample", input: {} }, root);
        const { thing: board } = await make(chat, Board);
        const { thing: book } = await make(chat, Book);
        const { thing: shared } = await make(parent, Book);
        const plan = await root.get(Board.contract, {
          workspace,
          thing: board,
        });
        const local = await root.get(Book.contract, { workspace, thing: book });
        const origin = await root.get(Book.contract, {
          workspace: project,
          thing: shared,
        });
        const inherited = await root.get(Book.contract, {
          workspace,
          thing: shared,
        });
        const bots = await root.get(BotControls, { session: h.session });
        const note = {
          key: "storage",
          text: "Synthetic Pebble",
          source: "manual",
          date: "today",
          revision: "first",
          expected: "",
        };
        await origin.change(note, root);
        await local.change(
          { ...note, key: "memory.auto", text: `on:${principal.person}` },
          root,
        );
        await plan.change(
          { action: "start", goal: "Sample goal", steps: ["Review"] },
          root,
        );
        const held = await h.held(
          board,
          (item) => item.granted.has("write"),
          within("board", ctx),
        );
        const notebook = await h.held(
          book,
          (item) => item.granted.has("write"),
          within("book", ctx),
        );
        const check = async (hasTasks, hasMemory) => {
          await until(
            held.ref.plan,
            (p) => p.revision === Number(hasTasks),
            within("plan visibility", ctx),
          );
          await until(
            notebook.ref.data,
            (d) => d.includes("memory.auto") === hasMemory,
            within("notes visibility", ctx),
          );
          const code = `return {tasks:'forge__tasks__board__plan' in tools,memory:'forge__memory__book__make' in tools}`;
          h.respond([
            fauxAssistantMessage([fauxToolCall("codemode", { code })], {
              stopReason: "toolUse",
            }),
            fauxAssistantMessage([fauxText("Done")]),
          ]);
          await h.ask("Check tools", ctx);
          const result = h.results().at(-1);
          assert.equal(result.isError, false, result.text);
          assert.deepEqual(
            JSON.parse(result.text.slice(result.text.indexOf("{"))),
            { tasks: hasTasks, memory: hasMemory },
          );
          assert.equal(h.sections().has("task-checkpoint"), hasTasks);
        };
        await check(true, true);
        await chat.hideThing({ thing: memory, shown: false }, root);
        await check(true, false);
        assert.match(origin.data.value, /Pebble/);
        assert.equal(inherited.data.value, "[]");
        await assert.rejects(local.change(note, root));
        await assert.rejects(make(chat, Book));
        await assert.rejects(bots.change({ action: "get" }, root));
        h.respond([fauxAssistantMessage([fauxText("Done")])]);
        await h.ask("My editor is Neovim", ctx);
        await parent.hideThing({ thing: tasks, shown: false }, root);
        await check(false, false);
        await assert.rejects(
          plan.change({ action: "advance", revision: 1 }, root),
        );
        for (const name of ["attention", "checklist"]) {
          const offers = [];
          channel(`forge.tasks.${name}.v1`).publish({ offers });
          assert.equal(offers.length, 1);
          await assert.rejects(offers[0](h.session, root));
        }
        await chat.hideThing({ thing: memory, shown: true }, root);
        await parent.hideThing({ thing: tasks, shown: true }, root);
        await check(true, true);
        assert.equal(plan.plan.value.goal, "Sample goal");
        assert.match(inherited.data.value, /Pebble/);
        assert.doesNotMatch(local.data.value, /Neovim|Pebble/);
        // Place-protected markers require their own switch on Pi 1.12.0. Quiet
        // projects still inherit no books or boards from above.
        await parent.setShowsThings({ shown: false }, root);
        await parent.hideThing({ thing: memory, shown: false }, root);
        await parent.hideThing({ thing: tasks, shown: false }, root);
        await assert.rejects(make(parent, Book));
        await assert.rejects(make(parent, Board));
        await assert.rejects(make(chat, Book));
        await assert.rejects(make(chat, Board));
      },
      ctx,
      { principal },
    );
  },
);
