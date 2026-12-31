import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  until,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { Panel, PanelV1 } from "./contract.ts";
const dir = fileURLToPath(new URL("./", import.meta.url));
async function fixture(t) {
  const server = await testServer({ plugins: [dir, TEST_MODEL_PROVIDER] }, ctx);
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
    { plugins: [dir], settings: "agent thing" },
    ctx,
  );
  const admin = await owner(server, ctx),
    client = await server.client(admin, ctx);
  return { server, h, client, admin };
}
test(
  "native main: owner answers a pending tool once without a new input",
  { timeout: 30000 },
  async (t) => {
    const { server, h, client } = await fixture(t);
    const input = {
      question: "Which format?",
      choices: ["Plain", "Table"],
      language: "en",
    };
    const code = `return await tools.forge__ask__tools__choose(${JSON.stringify(input)})`;
    h.respond([
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage([fauxText("Done")]),
    ]);
    const guest = await person(server, { name: "Guest" }, ctx);
    await assert.rejects(
      (await server.client(guest, ctx)).root(
        async (root) =>
          (await root.get(Panel, { session: h.session })).pick(
            { id: "bad", index: 0 },
            root,
          ),
        ctx,
      ),
    );
    await client.root(async (root) => {
      const p = await root.get(PanelV1, { session: h.session });
      const run = h.ask("Example", ctx);
      const card = await Promise.race([
        until(p.card, (v) => !!v, root),
        run.then(() => {
          throw Error(JSON.stringify(h.results().at(-1)).slice(0, 450));
        }),
      ]);
      assert.equal(card.question, input.question);
      assert.equal(await p.pick({ id: card.id, index: 9 }, root), false);
      assert.equal(await p.pick({ id: card.id, index: 1 }, root), true);
      assert.equal(await p.pick({ id: card.id, index: 0 }, root), false);
      await run;
      assert.equal(h.results().length, 2);
      assert.match(h.results()[1].text, /Unanswered/);
      assert.match(h.results()[0].text, /Table/);
    }, ctx);
  },
);

const grouped = {
  language: "en",
  question: "Format?",
  choices: ["Table", "List"],
  more: [{ question: "Length?", choices: ["Brief", "Detailed"] }],
};
function start(h) {
  const code = `return await tools.forge__ask__tools__choose(${JSON.stringify(grouped)})`;
  h.respond([
    fauxAssistantMessage([fauxToolCall("codemode", { code })], {
      stopReason: "toolUse",
    }),
    fauxAssistantMessage([fauxText("Done")]),
  ]);
  return h.ask("Example", ctx);
}
const pendingCard = (p, run, root) =>
  Promise.race([
    until(p.card, (v) => !!v?.progress, root),
    run.then(() => {
      throw Error("No group was offered");
    }),
  ]);

test(
  "native group: private drafts survive reconnect, partial replies stay pending, concurrent submissions are checked",
  { timeout: 30000 },
  async (t) => {
    const { server, h, client, admin } = await fixture(t);
    const guest = await person(server, { name: "Guest" }, ctx);
    const params = { session: h.session };
    const run = start(h);
    const id = await client.root(async (root) => {
      const p = await root.get(Panel, params);
      const card = await pendingCard(p, run, root);
      const id = card.id;
      assert.equal(await p.pick({ id, index: 0 }, root), false);
      const save = { id, revision: 0, action: "save", item: 0, index: 1 };
      const concurrent = await Promise.all([
        p.edit(save, root),
        p.edit(save, root),
      ]);
      assert.deepEqual(concurrent.sort(), [false, true]);
      assert.equal(
        await p.edit({ ...save, revision: 1, item: 1, index: 0 }, root),
        true,
      );
      assert.equal(
        await p.edit({ id, revision: 2, action: "submit", items: [0] }, root),
        true,
      );
      assert.equal(
        await p.edit({ ...save, revision: 3, index: 0 }, root),
        false,
      );
      await assert.rejects(
        (await server.client(guest, ctx)).root(async (other) => {
          const held = await other.get(Panel, params);
          await held.edit({ ...save, revision: 3, item: 1 }, other);
        }, ctx),
      );
      return id;
    }, ctx);
    const fresh = await server.client(admin, ctx);
    await fresh.root(async (root) => {
      const p = await root.get(Panel, params);
      const card = await pendingCard(p, run, root);
      assert.equal(card.id, id);
      assert.deepEqual(card.progress, {
        revision: 3,
        rows: [
          { index: 1, submitted: true },
          { index: 0, submitted: false },
        ],
      });
      const old = await root.get(PanelV1, params);
      assert.equal(await until(old.card, (v) => v !== undefined, root), null);
      const submit = { id, action: "submit", revision: 3, items: [1] };
      assert.equal(await p.edit({ ...submit, id: "stale" }, root), false);
      assert.equal(await p.edit(submit, root), true);
      assert.equal(await p.edit(submit, root), false);
      await run;
      const result = h.results().at(-1).text;
      assert.match(result, /List.*Brief/s);
      assert.match(result, /Not authorization/);
      assert.doesNotMatch(result, /progress|submitted|revision/);
    }, ctx);
  },
);

test(
  "sharing a private chat withdraws drafts and submitted items even without another click",
  { timeout: 30000 },
  async (t) => {
    const { server, h, client } = await fixture(t);
    const guest = await person(server, { name: "Guest" }, ctx);
    await client.root(async (root) => {
      const p = await root.get(Panel, { session: h.session });
      const run = start(h);
      const { id } = await pendingCard(p, run, root);
      assert.ok(
        await p.edit(
          { action: "save", id, revision: 0, item: 1, index: 1 },
          root,
        ),
      );
      assert.ok(
        await p.edit({ action: "submit", id, revision: 1, items: [1] }, root),
      );
      assert.ok(
        await p.edit(
          { action: "save", id, revision: 2, item: 0, index: 0 },
          root,
        ),
      );
      const chat = await root.get(Workspace, { workspace: h.workspace });
      await withTicks(chat, "share").setRole(
        { party: { kind: "person", person: guest.person }, role: "viewer" },
        root,
      );
      await until(p.card, (v) => v === null, root);
      assert.equal(
        await p.edit({ action: "submit", id, revision: 3, items: [0] }, root),
        false,
      );
      await run;
      const result = h.results().at(-1).text;
      assert.match(result, /Unanswered/);
      assert.doesNotMatch(result, /Table|Detailed|answers|progress/);
    }, ctx);
  },
);
