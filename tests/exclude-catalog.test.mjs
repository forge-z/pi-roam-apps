import { test } from "node:test";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  Workspace,
  ThingsList,
  BACKGROUND_CONTEXT as ctx,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  thingsStore,
  within,
  owner,
} from "@earendil-works/pi-roam/v1/testing";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
    const server = await testServer(
      { plugins: all.map((n) => fileURLToPath(new URL(n + "/", dir))) },
      ctx,
    );
    t.after(() => server.close(ctx));
    const store = await thingsStore(server.host, ctx);
    const admin = await owner(server, ctx),
      by = { kind: "person", person: admin.person };
    const parent = await store.makeWorkspace(
      {
        workspace: store.pi,
        kind: Project.name,
        name: "Example",
        input: { folder: server.home },
        by,
      },
      ctx,
    );
    const chat = (workspace) =>
      store.makeWorkspace(
        {
          workspace,
          kind: SessionWorkspace.name,
          name: "Fixture",
          input: { model: null, location: null, shared: false },
          by,
        },
        ctx,
      );
    const one = await chat(parent),
      other = await chat(store.pi);
    const client = await server.client(admin, ctx);
    await client.root(async (root) => {
      const place = await root.get(Workspace, { workspace: parent });
      const lookup = async (workspace, kind) =>
        root.get(ThingsList, { workspace, kind, from: "" });
      const markers = [];
      const present = (r) => r.available && r.letIn && !r.hidden && !r.blocked;
      for (const kind of gates) {
        const list = await lookup(one, kind);
        const visible = await until(
          list.list,
          (v) => v.rows.some(present),
          within(kind, root),
        );
        const thing = visible.rows.find(present).thing;
        markers.push(thing);
        await place.hideThing({ thing, shown: false }, root);
      }
      const check = async (workspace, on) => {
        for (const kind of gates) {
          const list = await lookup(workspace, kind);
          const w = await list.list.watch(root);
          const active = w.value.rows.some(present);
          await w.stop();
          assert.equal(active, on, kind);
        }
      };
      const next = await chat(parent);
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
