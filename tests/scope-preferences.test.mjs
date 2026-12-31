import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { facet } from "./fixtures/web.mjs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
import { PreferenceViews } from "@earendil-works/pi-roam/v1/web/preferences";
import { MyPreferences } from "@earendil-works/pi-roam/v1/preferences";
import {
  owner,
  person,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";

// Baselines are intentional. An upgrade must not change an existing form or turn on work.
const defaults = {
  "clean-ui": { Look: "Clean", Accent: "Classic", Contrast: "Standard" },
  crm: { First: "Pipeline" },
  goals: { Turns: "3", Minutes: "10", Tokens: "60000" },
  health: { Rows: "30" },
  skills: { Sort: "Recent" },
  stats: { Period: "day", Depth: "250" },
  tasks: { Progress: "Show" },
  "token-speed": { Speed: "Show" },
  usage: { Quotas: "Show" },
  voice: { Mic: "Show" },
};
const plugin = (name) => new URL(`../plugins/${name}/`, import.meta.url);
const read = (name, file) => readFileSync(new URL(file, plugin(name)), "utf8");
const names = Object.keys(defaults);
const sample = new URL("display.tsx?picker", plugin("voice"));
const fixture =
  "data:text/javascript," +
  encodeURIComponent(`
export const env={};
export const usePageView=()=>env.page;
export const useState=()=>[true,()=>{}];
export const usePreference=()=>[env.settings,async value=>{env.settings=value}];
export const preferenceView=(_,view)=>{env.view=view};
export const PreferenceChoice='choice',ValueRow='value';
`);
const { env } = await import(fixture);
const { display, useDisplay } = await facet(
  sample,
  fixture,
  (id) => id === "react" || id.startsWith("@earendil-works/pi-roam/v1/web"),
);

test("each standalone web facet registers its own choices in Pi Preferences", async () => {
  for (const name of names) {
    assert.equal(read(name, "display.tsx"), read("voice", "display.tsx"));
    const web = await facet(new URL("web.tsx", plugin(name)));
    const registry = new Map();
    web.default.setup(
      {},
      {
        contribute(r, v) {
          assert.equal(registry.has(r.name), false);
          registry.set(r.name, v);
        },
      },
    );
    const views = registry.get(PreferenceViews.name);
    const keys = Object.keys(defaults[name]);
    assert.equal(views.length, keys.length);
    const definitions = await import(new URL("plugin.ts", plugin(name)));
    for (const k of keys) {
      assert.ok(views.some((v) => v.preference === definitions["pref" + k]));
      assert.ok(read(name, "web.tsx").includes("useDisplay(pref" + k + ")"));
    }
  }
});

test("real picker callbacks: Global, nested projects, current and future chats, moving and resetting one exception", async () => {
  const page = (...path) => {
    env.page = {
      kind: "app",
      path: ["Global", ...path].map((workspace) => ({
        workspace,
        name: workspace,
        present: true,
      })),
    };
  };
  env.settings = { base: "Show", overrides: [] };
  display({}, {}, {}, {}, ["Show", "Hide"]);
  const pick = async (label, value) => {
    const [summary, rows] = env.view.component({ label: "Example" }).props
      .children;
    assert.equal(summary.props.value, useDisplay());
    const row = rows.find((r) => r.props.label === label);
    assert.equal(
      row.props.options.some((o) => o.value === ""),
      label !== "All chats",
    );
    assert.ok(row.props.options.some((o) => o.value === value));
    await row.props.onPick(value, ctx);
  };
  page("Team", "Project", "Chat");
  await pick("All chats", "Hide");
  assert.equal(useDisplay(), "Hide");
  assert.deepEqual(env.settings.overrides, []);
  await pick("Team", "Show");
  await pick("Project", "Hide");
  await pick("Chat", "Show");
  assert.equal(useDisplay(), "Show");
  page("Team", "Project", "New");
  assert.equal(useDisplay(), "Hide");
  await pick("Project", "");
  assert.equal(useDisplay(), "Show");
  await pick("Team", "");
  assert.equal(useDisplay(), "Hide");
  page("Chat");
  assert.equal(useDisplay(), "Show");
  env.page.kind = "target";
  assert.equal(useDisplay(), "Show");
  env.page.path.at(-1).present = false;
  assert.equal(useDisplay(), "Hide");
  env.page = { kind: "loading" };
  assert.equal(useDisplay(), "Hide");
  page("Chat");
  await pick("Chat", "");
  assert.deepEqual(env.settings, { base: "Hide", overrides: [] });
  page("New");
  assert.equal(useDisplay(), "Hide");
  await pick("All chats", "Show");
  assert.equal(useDisplay(), "Show");
});

test(
  "Pi 1.12 serves every declared preference independently, validates values and isolates people",
  { timeout: 45000 },
  async (t) => {
    const server = await testServer(
      { plugins: names.map((n) => fileURLToPath(plugin(n))) },
      ctx,
    );
    t.after(() => server.close(ctx));
    const admin = await server.client(await owner(server, ctx), ctx);
    const other = await server.client(
      await person(server, { name: "Other" }, ctx),
      ctx,
    );
    for (const name of names) {
      const module = await import(new URL("plugin.ts", plugin(name)));
      for (const [id, base] of Object.entries(defaults[name])) {
        const pref = module["pref" + id],
          key = pref.name;
        assert.equal(key, `forge.${name}.display-${id.toLowerCase()}`);
        const initial = { version: 1, value: { base, overrides: [] } };
        await admin.root(async (root) => {
          const row = await root.get(MyPreferences, { key });
          assert.deepEqual(row.current.value, initial, key);
          await assert.rejects(
            row.set(
              { version: 1, value: { base: "unknown", overrides: [] } },
              root,
            ),
          );
          const next = {
            version: 1,
            value: {
              base,
              overrides: [{ workspace: crypto.randomUUID(), value: base }],
            },
          };
          const setOverrides = (overrides) =>
            row.set({ version: 1, value: { base, overrides } }, root);
          const valid = next.value.overrides[0];
          await assert.rejects(setOverrides([{ ...valid, value: "unknown" }]));
          await assert.rejects(setOverrides(Array(257).fill(valid)));
          await row.set(next, root);
          await until(
            row.current,
            (v) => v?.value?.overrides?.length === 1,
            within("saved choice", ctx),
          );
          assert.deepEqual(row.current.value, next);
        }, ctx);
        await other.root(
          async (root) =>
            assert.deepEqual(
              (await root.get(MyPreferences, { key })).current.value,
              initial,
              key,
            ),
          ctx,
        );
      }
    }
  },
);
