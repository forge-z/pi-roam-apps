import { test } from "node:test";
import { readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import {
  BACKGROUND_CONTEXT as ctx,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { roam, seed, present, lookup, shown } from "./fixtures/roam.mjs";

test(
  "All session plugins together: project exclusion, sibling isolation, future chats and restoration",
  { timeout: 90000 },
  async (t) => {
    const dir = new URL("../plugins/", import.meta.url);
    const all = (await readdir(dir, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    // Backups contributes only to instance settings; no chat feature to disable.
    const contracts = new Set([
      "logins",
      "tasks",
      "memory",
      "ask",
      "browser",
      "office",
      "scheduler",
    ]);
    const gates = [];
    for (const n of all.filter((x) => x !== "backups")) {
      const file = contracts.has(n) ? "contract" : "plugin";
      const m = await import(`../plugins/${n}/${file}.ts`);
      const g = m.Availability || m.Tools || m.BrowserToolsKind;
      assert.ok(g, n);
      gates.push(g.name);
    }
    assert.equal(new Set(gates).size, all.length - 1);
    const app = await roam(t, all, { model: false });
    const parent = await app.project();
    const one = await app.session(parent),
      other = await app.session();
    const client = await app.server.client(app.admin, ctx);
    await client.root(async (root) => {
      const place = await root.get(Workspace, { workspace: parent });
      const markers = [];
      for (const kind of gates) {
        const thing = await seed(root, one, kind, present);
        markers.push(thing);
        await place.hideThing({ thing, shown: false }, root);
      }
      const check = async (workspace, on) => {
        for (const kind of gates) {
          const list = await lookup(root, workspace, kind);
          assert.equal(await shown(root, list), on, kind);
        }
      };
      const next = await app.session(parent);
      await check(next, false);
      await check(one, false);
      await check(other, true);
      for (const thing of markers)
        await place.hideThing({ thing, shown: true }, root);
      await check(one, true);
      await check(next, true);
      await check(other, true);
    }, ctx);
  },
);
