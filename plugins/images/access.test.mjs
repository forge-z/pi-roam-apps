import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  testServer,
  thingsStore,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import { Availability, available } from "./plugin.ts";

test("only readable, enabled access markers can open the local editor", () => {
  const row = {
    available: true,
    letIn: true,
    hidden: false,
    blocked: null,
    ticks: ["read"],
  };
  assert.ok(available(row));
  for (const change of [
    { available: false },
    { letIn: false },
    { hidden: true },
    { blocked: {} },
    { ticks: [] },
  ])
    assert.equal(available({ ...row, ...change }), false);
});

test(
  "standalone Images: chat and project exclusions, inheritance and recovery",
  { timeout: 60000 },
  async (t) => {
    const server = await testServer(
      { plugins: [fileURLToPath(new URL(".", import.meta.url))] },
      ctx,
    );
    t.after(() => server.close(ctx));
    const admin = await owner(server, ctx);
    const store = await thingsStore(server.host, ctx);
    const make = (kind, workspace, input) =>
      store.makeWorkspace(
        {
          kind: kind.name,
          workspace,
          name: "Sample",
          input,
          by: { kind: "person", person: admin.person },
        },
        ctx,
      );
    const project = await make(Project, store.pi, { folder: server.home });
    const chat = (parent) =>
      make(SessionWorkspace, parent, {
        model: null,
        location: null,
        shared: false,
      });
    const first = await chat(project),
      sibling = await chat(project),
      other = await chat(store.pi);
    const client = await server.client(admin, ctx);
    await client.root(async (root) => {
      const rows = async (workspace) => {
        const view = await root.get(ThingsList, {
          workspace,
          kind: Availability.name,
          from: "",
        });
        return (await until(view.list, (v) => !!v, within("Images", root)))
          .rows;
      };
      const { thing } = (await rows(first)).find(available);
      const show = async (workspace, shown) =>
        (await root.get(Workspace, { workspace })).hideThing(
          { thing, shown },
          root,
        );
      const enabled = async (workspace) =>
        (await rows(workspace)).some(available);
      await show(first, false);
      assert.equal(await enabled(first), false);
      assert.equal(await enabled(sibling), true);
      await show(first, true);
      assert.equal(await enabled(first), true);
      await show(project, false);
      const future = await chat(project);
      for (const workspace of [first, sibling, future])
        assert.equal(await enabled(workspace), false);
      assert.equal(await enabled(other), true);
      await show(project, true);
      for (const workspace of [first, sibling, future])
        assert.equal(await enabled(workspace), true);
    }, ctx);
  },
);
