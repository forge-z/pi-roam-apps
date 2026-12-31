import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKGROUND_CONTEXT as ctx,
  NO_THING,
  ShareList,
  ThingsList,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { roam, plugin, gateSwitches } from "./fixtures/roam.mjs";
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
    const app = await roam(t, ["crm", "skills", "stats"]);
    const h = await app.chat({
      plugins: [plugin("stats")],
      settings: "agent thing",
    });
    const client = await app.server.client(app.admin, ctx);
    const parent = await app.project();
    await app.move(h.workspace, parent);
    const other = await app.session();
    const toggle = await gateSwitches(app, h.session, [
      DraftAccess,
      StatsAccess,
      SalesAccess,
    ]);
    await client.root(async (root) => {
      const set = (workspace, kind, shown) =>
        toggle(root, workspace, kind, shown);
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
      await assert.rejects(
        list(await read(Library, await app.session(parent))),
      );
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
    shares.set(NO_THING, valid).set("agent", valid);
    await check();
    for (const thing of [NO_THING, "agent"]) {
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
      shares.set(thing, valid);
    }
  }
});
