import test from "node:test";
import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { HeldThings } from "@earendil-works/pi-roam/v1/worker/harness";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { roam, runTool, seed, show as setShown } from "./fixtures/roam.mjs";
import { Availability as Exa } from "../plugins/exa/plugin.ts";
import { Panel, Destination, Research } from "../plugins/exa/contract.ts";
import { Selected } from "../plugins/exa/private.ts";
import { Availability as Fallback } from "../plugins/fallback/plugin.ts";
import { Setup } from "../plugins/fallback/route.ts";
import { Review } from "../plugins/fallback/contract.ts";

test(
  "Local exclusions block Exa at both ends and Fallback independently, without losing the source key",
  { timeout: 60000 },
  async (t) => {
    const app = await roam(t, ["exa", "fallback"]);
    const { server, admin, store, by } = app;
    const chat = await app.chat({ settings: "agent thing" });
    const { session } = chat;
    const client = await server.client(admin, ctx);
    const asOwner = (fn) => client.root(fn, ctx);
    const project = await app.project();
    await app.move(session, project);
    const source = await app.session(store.pi, { model: null, location: null });
    const thing = await store.make(
      { workspace: source, kind: Panel.name, name: "Synthetic", input: {}, by },
      ctx,
    );
    const panel = (fn) =>
      asOwner(async (root) =>
        fn(await root.get(Panel.contract, { workspace: source, thing }), root),
      );
    const first = (kind) =>
      asOwner((root) => seed(root, store.pi, kind.name, () => true));
    const exa = await first(Exa),
      fallback = await first(Fallback);
    const show = (workspace, thing, shown) =>
      asOwner((root) => setShown(root, workspace, thing, shown));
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
      const result = await runTool(chat, code, "List available tools");
      assert.equal(result.trim().split("\n").at(-1), enabled ? "4" : "0");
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
