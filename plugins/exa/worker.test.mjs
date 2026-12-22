import { Panel } from "./contract.ts";
import { owner } from "@earendil-works/pi-roam/v1/testing";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
const ROOT = fileURLToPath(new URL("./", import.meta.url));
test(
  "Pi Roam agent creates a session panel; search refuses before setup",
  { timeout: 35000 },
  async (t) => {
    const server = await testServer(
      { plugins: [ROOT, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h;
    const denied = await fetch(
      `http://127.0.0.1:${server.port}/x/forge.exa/webhook`,
      { method: "POST", body: "{}" },
    );
    t.after(async () => {
      try {
        await h?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    assert.equal(denied.status, 401);
    h = await testHarness(server, { plugins: [ROOT] }, ctx);
    const ask = async (code) => {
      h.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("Done.")]),
      ]);
      await h.ask("Check the plugin.", ctx);
      return h.results().at(-1).text;
    };
    const msg = await ask("return await tools.forge__exa__panel__make({})");
    assert.match(msg, /panel/);
    const { panel } = JSON.parse(msg.slice(msg.indexOf("{")));
    await h.held(panel, (t) => t.granted.has("use"), ctx);
    assert.match(
      await ask("return await tools.forge__exa__panel__search({query:'test'})"),
      /Connect an Exa key/,
    );
    const principal = await owner(server, ctx);
    const connect = (key) =>
      server.host.root(
        async (root) => {
          const ref = await root.get(Panel.contract, {
            workspace: h.workspace,
            thing: panel,
          });
          return ref.connect({ key }, root);
        },
        ctx,
        { principal },
      );
    assert.equal(await connect("synthetic-placeholder-credential"), "ok");
    // A local refusal after vault lookup checks the real call path without network traffic.
    assert.match(
      await ask(
        "return await tools.forge__exa__panel__request({operation:'createAgentRun'})",
      ),
      /confirmation required/,
    );
    assert.equal(await connect(""), "ok");
  },
);
