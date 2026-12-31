import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Destination, Panel } from "./contract.ts";
import { Selected } from "./private.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  until,
  withAbortSignal,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  owner,
  person,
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
    const cleanup = new AsyncDisposableStack();
    t.after(() => cleanup.disposeAsync());
    cleanup.defer(() => server.close(ctx));
    const denied = await fetch(
      `http://127.0.0.1:${server.port}/x/forge.exa/webhook`,
      { method: "POST", body: "{}" },
    );
    assert.equal(denied.status, 401);
    const open = () => testHarness(server, { plugins: [ROOT] }, ctx);
    const source = await open();
    cleanup.defer(() => source.close(ctx));
    const ask = async (h, tool, args = {}) => {
      const code = `return await tools.forge__exa__panel__${tool}(${JSON.stringify(args)})`;
      h.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("Done.")]),
      ]);
      assert.equal((await h.ask("Check the plugin.", ctx)).status, "done");
      return h.results().at(-1).text;
    };
    const msg = await ask(source, "make");
    assert.match(msg, /panel/);
    const { panel } = JSON.parse(msg.slice(msg.indexOf("{")));
    await source.held(panel, (t) => t.granted.has("use"), ctx);
    assert.match(
      await ask(source, "search", { query: "test" }),
      /Connect an Exa key/,
    );
    const principal = await owner(server, ctx);
    const connect = (key) =>
      server.host.root(
        async (root) => {
          const ref = await root.get(Panel.contract, {
            workspace: source.workspace,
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
      await ask(source, "request", { operation: "createAgentRun" }),
      /confirmation required/,
    );
    // An opt-in, panel-less worker uses the source vault binding, never the source inbox.
    const second = await open();
    try {
      const shortcut = async (who = principal, session = second.workspace) =>
        (await server.client(who, ctx)).root(
          async (root) =>
            (await root.get(Destination, { session })).resolve({}, root),
          ctx,
        );
      assert.equal((await shortcut()).target, undefined);
      const probe = () =>
        ask(second, "request", { operation: "search", json: "{}" });
      assert.match(await probe(), /Connect an Exa key/);
      const config = join(server.dataDir, "forge.exa.json");
      const selected = await server.host.registry(Selected, ctx);
      const configure = async (privatePanel) => {
        await writeFile(config, JSON.stringify({ privatePanel }));
        await until(
          selected,
          (id) => id === (privatePanel ?? null),
          withAbortSignal(AbortSignal.timeout(1500), ctx),
        );
      };
      await configure(panel);
      assert.deepEqual((await shortcut()).target, {
        thing: panel,
        workspace: source.workspace,
      });
      assert.equal(
        (await shortcut(principal, source.workspace)).target,
        undefined,
      );
      assert.match(await probe(), /JSON body is required/);
      assert.match(
        await ask(second, "request", { operation: "feed" }),
        /original Exa panel/,
      );
      const other = await person(server, { name: "Guest" }, ctx);
      await server.host.root(
        async (root) =>
          withTicks(
            await root.get(Workspace, { workspace: second.workspace }),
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
      assert.match(await probe(), /Private owner session required/);
      await configure();
      assert.match(await probe(), /Connect an Exa key/);
    } finally {
      await second.close(ctx);
    }
    assert.equal(await connect(""), "ok");
  },
);
