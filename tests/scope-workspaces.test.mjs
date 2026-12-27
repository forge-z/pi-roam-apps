import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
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
import { Book } from "../plugins/memory/contract.ts";
import { Board } from "../plugins/tasks/contract.ts";

const plugins = ["exa", "memory", "tasks"].map((name) =>
  fileURLToPath(new URL(`../plugins/${name}/`, import.meta.url)),
);

async function ask(chat, code) {
  chat.respond([
    fauxAssistantMessage([fauxToolCall("codemode", { code })], {
      stopReason: "toolUse",
    }),
    fauxAssistantMessage([fauxText("Done.")]),
  ]);
  assert.equal((await chat.ask("Check the sample.", ctx)).status, "done");
  const { active } = await chat.harness(ctx);
  await until(active, (busy) => !busy, within("idle worker", ctx));
  const result = chat.results().at(-1);
  assert.equal(result.isError, false, result.text);
  return JSON.parse(result.text.slice(result.text.indexOf("{")));
}

test(
  "Exa, Memory and Tasks work in existing and new project chats without adopting ancestor content",
  { timeout: 60000 },
  async (t) => {
    const server = await testServer(
      { plugins: [...plugins, TEST_MODEL_PROVIDER] },
      ctx,
    );
    const chats = [];
    t.after(async () => {
      try {
        await Promise.all(chats.map((chat) => chat.close(ctx)));
      } finally {
        await server.close(ctx);
      }
    });
    const store = await thingsStore(server.host, ctx);
    const principal = await owner(server, ctx);
    const by = { kind: "person", person: principal.person };
    const project = await store.makeWorkspace(
      {
        workspace: store.pi,
        kind: Project.name,
        name: "Sample",
        input: { folder: server.home },
        by,
      },
      ctx,
    );
    async function projectChat() {
      // Pi 1.12's testHarness creates sessions directly under Global.
      const chat = await testHarness(server, { plugins }, ctx);
      chats.push(chat);
      await store.moveWorkspace(
        { parent: store.pi, workspace: chat.workspace, to: project },
        ctx,
      );
      return chat;
    }
    const existing = await projectChat();
    const asOwner = (fn) => server.host.root(fn, ctx, { principal });
    async function seed(workspace, { name: kind, contract }, input) {
      const thing = await store.make(
        { workspace, kind, name: "Sample", input: {}, by },
        ctx,
      );
      await asOwner(async (root) => {
        const ref = await root.get(contract, { workspace, thing });
        const result = await ref.change(input, root);
        if (kind === Board.name) assert.equal(result.plan.status, "active");
      });
      return thing;
    }
    const globalBook = await seed(store.pi, Book, {
      key: "sample",
      text: "Global",
      source: "manual",
      date: "today",
      revision: "one",
      expected: "",
    });
    const projectBoard = await seed(project, Board, {
      action: "start",
      goal: "Project",
      steps: ["Review"],
    });
    function adapter(name) {
      const offers = [];
      channel(`forge.tasks.${name}.v1`).publish({ offers });
      assert.equal(offers.length, 1);
      return (chat) => asOwner((root) => offers[0](chat.session, root));
    }
    const attention = adapter("attention");
    const checklist = adapter("checklist");
    async function check(chat) {
      for (const [id, depth] of [
        [globalBook, 2],
        [projectBoard, 1],
      ]) {
        const held = await chat.held(
          id,
          (row) => row.depth === depth,
          within("ancestor content", ctx),
        );
        assert.equal(held.granted.has("read"), true);
        assert.equal(held.granted.has("write"), false);
      }
      const result = await ask(
        chat,
        `
        const {book} = await tools.forge__memory__book__make({name:'Local'});
        const recall = book => tools.forge__memory__book__recall({book, query:''});
        return {
          global: (await recall('${globalBook}')).notes[0].text,
          local: (await recall(book)).total,
          exa: (await tools.forge__exa__panel__request({operation:'feed'})).status,
          task: (await tools.forge__tasks__board__plan({action:'get'})).message,
        }`,
      );
      assert.deepEqual(result, {
        global: "Global",
        local: 0,
        exa: "Connect an Exa key in the panel first",
        task: "No session task.",
      });
      assert.equal(chat.sections().has("exa-web"), false);
      assert.equal(chat.sections().has("task-checkpoint"), false);
      assert.equal(await attention(chat), null);
      assert.equal(await checklist(chat), null);
    }
    await check(existing);
    await ask(
      existing,
      `return await tools.forge__tasks__board__plan({action:'start',goal:'Local',steps:['Review']})`,
    );
    assert.equal((await attention(existing)).title, "Local");
    assert.equal((await checklist(existing)).goal, "Local");
    await check(await projectChat());
    const parent = await seed(project, Book, {
      key: "build",
      text: "Synthetic build target",
      source: "manual",
      date: "today",
      revision: "two",
      expected: "",
    });
    await existing.held(
      parent,
      (t) => t.depth === 1,
      within("project book", ctx),
    );
    const { book } = await ask(
      existing,
      `const {book}=await tools.forge__memory__book__make({name:'Personal'});await tools.forge__memory__book__remember({book,key:'memory.auto',text:'on:${principal.person}',source:'test',expected:''});return {book}`,
    );
    const local = await existing.held(
      book,
      (t) => t.granted.has("write"),
      within("local book", ctx),
    );
    const pin = async (id) => {
      existing.respond([fauxAssistantMessage([fauxText("Done.")])]);
      assert.equal(
        (await existing.ask("Pi Memory: project " + id, ctx)).status,
        "done",
      );
      return JSON.parse(local.ref.data.value).find(
        (n) => n.key === "memory.project",
      )?.text;
    };
    assert.equal(await pin(globalBook), undefined);
    assert.equal(await pin(parent), parent);
    assert.equal(await pin("off"), undefined);
    await store.moveWorkspace(
      { parent: project, workspace: existing.workspace, to: store.pi },
      ctx,
    );
    await existing.held(
      globalBook,
      (t) => t.depth === 1,
      within("global one level up", ctx),
    );
    assert.equal(await pin(globalBook), undefined);
  },
);
