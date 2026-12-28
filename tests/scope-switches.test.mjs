import assert from "node:assert/strict";
import test from "node:test";
import {
  BACKGROUND_CONTEXT as ctx,
  agentTool,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { toolChat, runTool, ownerProject } from "./fixtures/roam.mjs";
import { Tools as Ask } from "../plugins/ask/contract.ts";
import { Tools as Office } from "../plugins/office/contract.ts";
import { Tools as Scheduler } from "../plugins/scheduler/contract.ts";

const kinds = [
  [Ask, "choose"],
  [Office, "document"],
  [Scheduler, "reminders"],
];
test(
  "Ask, Office and Scheduler: Global defaults, project and session overrides, then inheritance again",
  { timeout: 45000 },
  async (t) => {
    const { server, h, client, store } = await toolChat(t, [
      "ask",
      "office",
      "scheduler",
    ]);
    const run = async (code) =>
      (await runTool(h, code, "Check the available tools"))
        .trimEnd()
        .split("\n")
        .at(-1);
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
      const { project, move } = await ownerProject(root, server, store.pi);
      await move(h);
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
