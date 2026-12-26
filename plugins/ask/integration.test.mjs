import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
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
import { Panel } from "./contract.ts";
const dir = fileURLToPath(new URL("./", import.meta.url));
test(
  "native main: owner answers a pending tool once without a new input",
  { timeout: 30000 },
  async (t) => {
    const server = await testServer(
      { plugins: [dir, TEST_MODEL_PROVIDER] },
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
      { plugins: [dir], settings: "agent thing" },
      ctx,
    );
    const admin = await owner(server, ctx),
      client = await server.client(admin, ctx);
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
      const p = await root.get(Panel, { session: h.session });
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
