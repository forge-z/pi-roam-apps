import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  Workspace,
  until,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
import { Availability as Exa } from "../plugins/exa/plugin.ts";
import { Panel, Destination, Research } from "../plugins/exa/contract.ts";
import { Selected } from "../plugins/exa/private.ts";
import { Availability as Fallback } from "../plugins/fallback/plugin.ts";
import { Setup } from "../plugins/fallback/route.ts";
import { Review } from "../plugins/fallback/contract.ts";

const plugins = ["exa", "fallback"].map((name) =>
  fileURLToPath(new URL(`../plugins/${name}/`, import.meta.url)),
);

test(
  "Local exclusions block Exa at both ends and Fallback independently, without losing the source key",
  { timeout: 60000 },
  async (t) => {
    const server = await testServer(
      { plugins: [...plugins, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let chat;
    t.after(async () => {
      try {
        await chat?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    chat = await testHarness(server, { plugins, settings: "agent thing" }, ctx);
    const session = chat.session;
    const admin = await owner(server, ctx);
    const client = await server.client(admin, ctx);
    const store = await thingsStore(server.host, ctx);
    const asOwner = (fn) => client.root(fn, ctx);
    const by = { kind: "person", person: admin.person };
    const project = await store.makeWorkspace(
      {
        workspace: store.pi,
        kind: Project.name,
        name: "Example",
        input: { folder: server.home },
        by,
      },
      ctx,
    );
    await store.moveWorkspace(
      { parent: store.pi, workspace: session, to: project },
      ctx,
    );
    const source = await store.makeWorkspace(
      {
        workspace: store.pi,
        kind: SessionWorkspace.name,
        name: "Source",
        input: { model: null, location: null },
        by,
      },
      ctx,
    );
    const thing = await store.make(
      { workspace: source, kind: Panel.name, name: "Synthetic", input: {}, by },
      ctx,
    );
    const panel = (fn) =>
      asOwner(async (root) =>
        fn(await root.get(Panel.contract, { workspace: source, thing }), root),
      );
    const seed = (kind) =>
      asOwner(async (root) => {
        const list = await root.get(ThingsList, {
          workspace: store.pi,
          kind: kind.name,
          from: "",
        });
        const { rows } = await until(
          list.list,
          (v) => v.rows.length > 0,
          within("seed", root),
        );
        return rows[0].thing;
      });
    const exa = await seed(Exa),
      fallback = await seed(Fallback);
    const show = (workspace, thing, shown) =>
      asOwner(async (root) =>
        (await root.get(Workspace, { workspace })).hideThing(
          { thing, shown },
          root,
        ),
      );
    const destination = () =>
      asOwner(async (root) =>
        (await root.get(Destination, { session })).resolve({}, root),
      );
    // Missing body: always rejected by local validation, even if a gate regresses.
    const probe = { operation: "search", json: "{}" };
    const research = () =>
      chat.host.root(
        async (root) => (await root.get(Research, {})).call(probe, root),
        ctx,
      );
    const setup = () =>
      asOwner(async (root) =>
        (await root.get(Setup, { session })).change({ op: "get" }, root),
      );
    const tools = async (enabled) => {
      const held = await chat.host.registry(HeldThings, ctx);
      await until(
        held,
        (v) => !!v && !!v.things.get(Exa.name)?.length === enabled,
        within("Exa access", ctx),
      );
      const code = `return ['make','search','request','catalog'].filter(name=>('forge__exa__panel__'+name) in tools).length`;
      chat.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("Done")]),
      ]);
      await chat.ask("List available tools", ctx);
      const result = chat.results().at(-1);
      assert.equal(result.isError, false, result.text);
      assert.equal(result.text.trim().split("\n").at(-1), enabled ? "4" : "0");
      assert.equal(chat.sections().has("exa-web"), enabled);
    };
    assert.equal(
      await panel((ref, root) =>
        ref.connect({ key: "synthetic-credential" }, root),
      ),
      "ok",
    );
    await writeFile(
      join(server.dataDir, "forge.exa.json"),
      JSON.stringify({ privatePanel: thing }),
    );
    await until(
      await server.host.registry(Selected, ctx),
      (id) => id === thing,
      within("default panel", ctx),
    );
    assert.equal((await destination()).target.thing, thing);
    assert.match((await research()).status, /JSON body is required/);
    await tools(true);
    await show(session, exa, false);
    await tools(false);
    assert.equal((await destination()).target, undefined);
    assert.match((await research()).status, /Private owner/);
    assert.equal((await setup()).configured, false);
    await show(session, exa, true);
    await show(project, fallback, false);
    await assert.rejects(setup());
    await assert.rejects(
      asOwner(async (root) =>
        (await root.get(Review, { session })).change({ action: "get" }, root),
      ),
    );
    await tools(true);
    await show(source, exa, false);
    assert.equal((await destination()).target, undefined);
    assert.match((await research()).status, /Private owner/);
    await panel(async (ref, root) => {
      assert.match((await ref.call(probe, root)).status, /disabled/);
      assert.match(await ref.connect({ key: "" }, root), /disabled/);
    });
    await show(source, exa, true);
    assert.match((await research()).status, /JSON body is required/);
    await show(project, fallback, true);
    assert.equal((await setup()).configured, false);
  },
);
