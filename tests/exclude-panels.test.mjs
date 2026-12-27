import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  until,
  NO_THING,
  ShareList,
  ThingsList,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  testServer,
  testHarness,
  owner,
  within,
  thingsStore,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import { Review as Sales } from "../plugins/crm/contract.ts";
import { Review as Stats } from "../plugins/stats/contract.ts";
import { Library } from "../plugins/skills/contract.ts";
import { Availability as DraftAccess } from "../plugins/skills/plugin.ts";
import { Availability as StatsAccess } from "../plugins/stats/plugin.ts";
import { Availability as SalesAccess } from "../plugins/crm/plugin.ts";

test(
  "Disable here withdraws even held panel references, not drafts or unrelated sessions",
  { timeout: 55000 },
  async (t) => {
    const plugins = ["crm", "skills", "stats"].map((name) =>
      fileURLToPath(new URL(`../plugins/${name}/`, import.meta.url)),
    );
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
      { plugins: [plugins[2]], settings: "agent thing" },
      ctx,
    );
    const store = await thingsStore(server.host, ctx);
    const admin = await owner(server, ctx);
    const client = await server.client(admin, ctx);
    const by = { kind: "person", person: admin.person };
    const make = (kind, workspace, input) =>
      store.makeWorkspace(
        { kind: kind.name, workspace, name: "Example", input, by },
        ctx,
      );
    const parent = await make(Project, store.pi, { folder: server.home });
    const chat = (workspace) =>
      make(SessionWorkspace, workspace, {
        model: null,
        location: null,
        shared: false,
      });
    await store.moveWorkspace(
      { workspace: h.workspace, parent: store.pi, to: parent },
      ctx,
    );
    const other = await chat(store.pi);
    await server.host.root(async (root) => {
      for (const gate of [DraftAccess, StatsAccess, SalesAccess]) {
        const list = await root.get(ThingsList, {
          workspace: h.session,
          kind: gate.name,
          from: "",
        });
        await until(
          list.list,
          (v) =>
            v.rows.some(
              (r) => r.available && r.letIn && !r.hidden && !r.blocked,
            ),
          within(gate.name, root),
        );
      }
    }, ctx);
    const seeds = await store.placesIn(store.pi, ctx);
    await client.root(async (root) => {
      const set = async (workspace, kind, shown) =>
        (await root.get(Workspace, { workspace })).hideThing(
          { thing: seeds.find((row) => row.kind === kind.name).thing, shown },
          root,
        );
      const read = async (ref, session = h.session) =>
        root.get(ref, { session });
      const sales = await read(Sales),
        stats = await read(Stats),
        library = await read(Library);
      const entries = () => sales.change({ action: "get" }, root);
      const snapshot = () => stats.read({ period: "day" }, root);
      const list = (ref = library) => ref.change({ action: "list" }, root);
      const item = await library.change(
        {
          action: "create",
          draft: {
            name: "audit",
            description: "Review records",
            body: "Check totals.",
            triggers: "Review records",
          },
        },
        root,
      );
      assert.ok(item.selected);
      assert.equal((await snapshot()).requests, 0);
      const original = await entries();
      await set(parent, DraftAccess, false);
      await assert.rejects(list());
      await assert.rejects(list(await read(Library, await chat(parent))));
      assert.equal(
        (await list(await read(Library, other))).items[0].id,
        item.selected,
      );
      assert.deepEqual(await entries(), original);
      await set(h.workspace, SalesAccess, false);
      await assert.rejects(entries());
      await set(parent, StatsAccess, false);
      await assert.rejects(snapshot());
      await set(h.workspace, SalesAccess, true);
      await set(parent, StatsAccess, true);
      await set(parent, DraftAccess, true);
      assert.equal((await list()).items[0].id, item.selected);
      assert.equal((await snapshot()).requests, 0);
      assert.deepEqual(await entries(), original);
    }, ctx);
  },
);

test("both share lists require the actual owner and exclude every foreign party", async () => {
  const principal = { kind: "person", person: "owner" };
  const ownerRow = { party: principal, owner: true };
  const agent = { party: { kind: "agent", session: "here" } };
  const valid = [agent, ownerRow];
  const snapshot = (value) => ({
    watch: async () => ({ value, stop: async () => {} }),
  });
  const shares = new Map();
  const fixture = {
    principal,
    async get(type, { thing }) {
      if (type === Things) return { owner: async () => principal.person };
      if (type === ThingsList)
        return { list: snapshot({ rows: [{ available: true, letIn: true }] }) };
      if (type === SessionAccess)
        return { answer: snapshot({ agentThing: "agent", ticks: ["read"] }) };
      assert.equal(type, ShareList);
      return { list: snapshot({ rows: shares.get(thing) }) };
    },
  };
  for (const name of [
    "crm",
    "goals",
    "office",
    "proactive",
    "skills",
    "stats",
    "voice",
  ]) {
    const { requirePrivate } = await import(`../plugins/${name}/private.ts`);
    const check = () => requirePrivate("here", fixture);
    for (const thing of [NO_THING, "agent"]) {
      shares.set(NO_THING, valid).set("agent", valid);
      await check();
      for (const rows of [
        [],
        [agent],
        [{ party: principal, owner: false }],
        [...valid, { party: { kind: "person", person: "another" } }],
        [...valid, { party: { kind: "agent", session: "other" } }],
        [{ party: { kind: "group" } }, ...valid],
      ]) {
        shares.set(thing, rows);
        await assert.rejects(check(), /owner-only/, name);
      }
    }
  }
});
