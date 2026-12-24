import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { person } from "@earendil-works/pi-roam/v1/testing";
import { Destination, Panel } from "./contract.ts";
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
  "Owner panel, private cross-session research, sharing refusal and opt-out",
  { timeout: 65000 },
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
    // An opt-in, panel-less worker uses the source vault binding, never the source inbox.
    const source = h;
    const second = await testHarness(server, { plugins: [ROOT] }, ctx);
    try {
      h = second;
      const shortcut = async (who = principal, session = h.workspace) =>
        (await server.client(who, ctx)).root(
          async (root) =>
            (await root.get(Destination, { session })).resolve({}, root),
          ctx,
        );
      assert.equal((await shortcut()).target, undefined);
      const probe = `return await tools.forge__exa__panel__request({operation:'search',json:'{}'})`;
      assert.match(await ask(probe), /Connect an Exa key/);
      const config = join(server.dataDir, "forge.exa.json");
      await writeFile(config, JSON.stringify({ privatePanel: panel }));
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const { target } = await shortcut();
      assert.equal(target.thing, panel);
      assert.equal(target.workspace, source.workspace);
      assert.deepEqual(Object.keys(target).sort(), ["thing", "workspace"]);
      assert.equal(
        (await shortcut(principal, source.workspace)).target,
        undefined,
      );
      assert.match(await ask(probe), /JSON body is required/);
      assert.match(
        await ask(
          `return await tools.forge__exa__panel__request({operation:'feed'})`,
        ),
        /original Exa panel/,
      );
      const other = await person(server, { name: "Guest" }, ctx);
      await server.host.root(
        async (root) =>
          withTicks(
            await root.get(Workspace, { workspace: h.workspace }),
            "share",
          ).setRole(
            { party: { kind: "person", person: other.person }, role: "viewer" },
            root,
          ),
        ctx,
        { principal },
      );
      assert.equal((await shortcut()).target, undefined);
      await assert.rejects(shortcut(other));
      assert.match(await ask(probe), /Private owner session required/);
      await writeFile(config, "{}");
      await new Promise((resolve) => setTimeout(resolve, 1500));
      assert.match(await ask(probe), /Connect an Exa key/);
    } finally {
      h = source;
      await second.close(ctx);
    }
    assert.equal(await connect(""), "ok");
  },
);
