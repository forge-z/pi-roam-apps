import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import test from "node:test";
import {
  BACKGROUND_CONTEXT as ctx,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
} from "@earendil-works/pi-roam/v1/worker";
import { roam, runTool, seed } from "./fixtures/roam.mjs";
import { Availability as Memory, Book } from "../plugins/memory/contract.ts";
import { BotControls } from "../plugins/memory/bots.ts";
import { Availability as Tasks, Board } from "../plugins/tasks/contract.ts";

test(
  "chat and project exclusions withdraw tools, hooks and live content without erasing it",
  { timeout: 60000 },
  async (t) => {
    const app = await roam(t, ["tasks", "memory"]);
    const { server, admin: principal } = app;
    const h = await app.chat({ settings: "agent thing" });
    const project = await app.project();
    await app.move(h.workspace, project);
    await server.host.root(
      async (root) => {
        const workspace = h.workspace;
        const chat = await root.get(Workspace, { workspace });
        const parent = await root.get(Workspace, { workspace: project });
        const marker = async (kind) => {
          const id = await seed(root, workspace, kind.name);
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
          const text = await runTool(h, code, "Check tools");
          assert.deepEqual(JSON.parse(text.slice(text.indexOf("{"))), {
            tasks: hasTasks,
            memory: hasMemory,
          });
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
