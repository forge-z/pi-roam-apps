import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  agentTool,
  BACKGROUND_CONTEXT as ctx,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  builtInPlugin,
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
import { Tools as Ask } from "../plugins/ask/contract.ts";
import { Tools as Office } from "../plugins/office/contract.ts";
import { Tools as Scheduler } from "../plugins/scheduler/contract.ts";

const kinds = [
  [Ask, "choose"],
  [Office, "document"],
  [Scheduler, "reminders"],
];
const plugins = ["ask", "office", "scheduler"].map((slug) =>
  fileURLToPath(new URL(`../plugins/${slug}/`, import.meta.url)),
);

test(
  "Ask, Office and Scheduler: Global defaults, project and session overrides, then inheritance again",
  { timeout: 45000 },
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
    h = await testHarness(
      server,
      {
        plugins: [...plugins, builtInPlugin("environments")],
        settings: "agent thing",
      },
      ctx,
    );
    const store = await thingsStore(server.host, ctx);
    const client = await server.client(await owner(server, ctx), ctx);
    const run = async (code) => {
      h.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("Done")]),
      ]);
      assert.equal(
        (await h.ask("Check the available tools", ctx)).status,
        "done",
      );
      const result = h.results().at(-1);
      assert.equal(result.isError, false, result.text);
      return result.text.trimEnd().split("\n").at(-1);
    };
    // Probe the worker's actual tool set on a fresh request, not just the saved settings.
    const actions = kinds.map(([kind, name]) => agentTool(kind.name, name));
    const management = kinds.flatMap(([kind]) =>
      ["make", "config", "switch"].map((verb) => agentTool(kind.name, verb)),
    );
    const all = [...actions, ...management];
    const available = async (expected) => {
      const result = await run(
        `return ${JSON.stringify(all)}.filter(name => name in tools).join(',')`,
      );
      assert.deepEqual(result.split(","), expected);
    };
    await client.root(async (root) => {
      const global = await root.get(Workspace, { workspace: store.pi });
      const { workspace: project } = await global.makeWorkspace(
        {
          kind: Project.name,
          name: "Sample",
          input: { folder: server.home },
        },
        root,
      );
      await global.moveWorkspace({ workspace: h.workspace, to: project }, root);
      const seeds = await store.placesIn(store.pi, ctx);
      const rows = kinds.map(([kind, tool]) => ({
        kind,
        tool,
        seed: seeds.find((row) => row.kind === kind.name),
      }));
      const held = async (thing, disabled) => {
        const entry = await h.held(
          thing,
          (item) => item.granted.has("use"),
          within("Use", ctx),
        );
        assert.equal(entry.granted.has("edit"), false);
        await until(
          entry.ref.disabled,
          (off) =>
            off.length === disabled.length &&
            disabled.every((key) => off.includes(key)),
          within("tool switches", ctx),
        );
      };
      for (const { seed } of rows) await held(seed.thing, []);
      await available(all);
      assert.match(
        await run(
          `return (await tools.forge__scheduler__tools__reminders({action:'list'})).status`,
        ),
        /No active Telegram pairing/,
      );
      for (const { kind, tool, seed } of rows) {
        const ref = await root.get(kind.contract, {
          workspace: store.pi,
          thing: seed.thing,
        });
        assert.deepEqual(await ref.switchTool({ tool, on: false }, root), [
          tool,
        ]);
        await held(seed.thing, [tool]);
      }
      await available(management);
      const override = async (workspace, switchesOff) => {
        const place = await root.get(Workspace, { workspace });
        const made = [];
        for (const { kind, seed, tool } of rows) {
          const disabled = switchesOff(tool);
          const { thing } = await place.makeThing(
            { kind: kind.name, name: seed.name, input: { disabled } },
            root,
          );
          await held(thing, disabled);
          made.push(thing);
        }
        return {
          made,
          async remove() {
            for (const thing of made) await place.removeThing({ thing }, root);
          },
        };
      };
      const defaults = await override(project, () => ["manage"]);
      await available(actions);
      // One chat turns only Ask off, keeping all three management switches off.
      const local = await override(h.workspace, (tool) =>
        tool === "choose" ? ["manage", tool] : ["manage"],
      );
      await available(
        actions.filter((name) => name !== agentTool(Ask.name, "choose")),
      );
      await local.remove();
      for (const thing of defaults.made) await held(thing, ["manage"]);
      await available(actions);
      await defaults.remove();
      for (const { seed, tool } of rows) await held(seed.thing, [tool]);
      await available(management);
    }, ctx);
  },
);
