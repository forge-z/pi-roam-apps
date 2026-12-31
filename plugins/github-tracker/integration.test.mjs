import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import {
  BACKGROUND_CONTEXT as ctx,
  Workspace,
  ThingsList,
  until,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  person,
  testServer,
  thingsStore,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import { Availability, available } from "./plugin.ts";
import { Tracker } from "./contract.ts";
import { Store } from "./store.ts";

test(
  "native owner, per-chat storage, revocation and final cleanup",
  { timeout: 45000 },
  async (t) => {
    const request = t.mock.method(globalThis, "fetch", async () =>
      Response.json([]),
    );
    const dir = fileURLToPath(new URL("./", import.meta.url));
    const server = await testServer({ plugins: [dir] }, ctx);
    t.after(() => server.close(ctx));
    const admin = await owner(server, ctx);
    const guest = await person(server, { name: "Guest" }, ctx);
    const things = await thingsStore(server.host, ctx);
    const make = (kind, workspace, input) =>
      things.makeWorkspace(
        {
          kind: kind.name,
          workspace,
          name: "Example",
          input,
          by: { kind: "person", person: admin.person },
        },
        ctx,
      );
    const parent = await make(Project, things.pi, { folder: server.home });
    const session = (workspace) =>
      make(SessionWorkspace, workspace, {
        model: null,
        location: null,
        shared: false,
      });
    const one = await session(parent),
      two = await session(things.pi);
    const saved = (session) =>
      server.host.root(
        async (root) =>
          (await root.get(Store, {})).apply(
            { session, owner: admin.person, input: { action: "list" } },
            root,
          ),
        ctx,
      );
    const client = await server.client(admin, ctx);
    const example = "sample/project";
    const list = { action: "list" };
    const refresh = { action: "refresh", name: example };
    await client.root(async (root) => {
      const here = await root.get(Tracker, { session: one });
      const sibling = await root.get(Tracker, { session: two });
      const run = (input, ref = here) => ref.run(input, root);
      const marker = await root.get(ThingsList, {
        workspace: one,
        kind: Availability.name,
        from: "",
      });
      const { rows } = await until(
        marker.list,
        (value) => value.rows.some(available),
        within("access", root),
      );
      const gate = rows.find(available).thing;
      const change = async (workspace, shown) =>
        (await root.get(Workspace, { workspace })).hideThing(
          { thing: gate, shown },
          root,
        );
      assert.deepEqual((await run(list)).names, []);
      assert.deepEqual(
        (await run({ action: "add", name: "Sample/Project" })).names,
        [example],
      );
      assert.deepEqual((await run(list, sibling)).names, []);
      assert.match((await run(refresh, sibling)).message, /not tracked/);
      assert.match(
        (await run({ action: "add", name: "../path" })).message,
        /owner/,
      );
      assert.equal(request.mock.callCount(), 0);
      assert.deepEqual((await run(refresh)).report.items, []);
      assert.equal(request.mock.callCount(), 1);
      assert.deepEqual(await run(list), { names: [example], message: "" });
      for (const workspace of [one, parent]) {
        await change(workspace, false);
        for (const action of [list, refresh, { action: "clear" }])
          await assert.rejects(run(action));
        if (workspace === parent)
          await assert.rejects(
            run(
              list,
              await root.get(Tracker, { session: await session(parent) }),
            ),
          );
        assert.deepEqual((await run(list, sibling)).names, []);
        await change(workspace, true);
        assert.deepEqual((await run(list)).names, [example]);
      }
      assert.equal(request.mock.callCount(), 1);
      await run({ action: "add", name: example }, sibling);
      assert.deepEqual(
        (await run({ action: "remove", name: example }, sibling)).names,
        [],
      );
      await run({ action: "add", name: example }, sibling);
      assert.deepEqual((await run({ action: "clear" }, sibling)).names, []);
      await run({ action: "add", name: example }, sibling);
      // Even a transient revocation invalidates the in-flight response.
      const revokeDuringRefresh = async (change) => {
        const start = Promise.withResolvers(),
          finish = Promise.withResolvers();
        request.mock.mockImplementationOnce(async () => {
          start.resolve();
          await finish.promise;
          return Response.json([]);
        });
        const pending = run(refresh);
        await start.promise;
        try {
          await change();
        } finally {
          finish.resolve();
        }
        await assert.rejects(pending);
      };
      await revokeDuringRefresh(async () => {
        await change(parent, false);
        await change(parent, true);
      });
      assert.deepEqual((await run(list)).names, [example]);
      const chat = await root.get(Workspace, { workspace: one });
      await revokeDuringRefresh(() =>
        chat.setRole(
          { party: { kind: "person", person: guest.person }, role: "viewer" },
          root,
        ),
      );
      await assert.rejects(run(list));
      await assert.rejects(run(refresh));
      assert.equal(request.mock.callCount(), 3);
    }, ctx);
    await assert.rejects(
      (await server.client(guest, ctx)).root(
        async (root) =>
          (await root.get(Tracker, { session: one })).run(list, root),
        ctx,
      ),
    );
    assert.deepEqual((await saved(one)).names, [example]);
    await client.root(
      async (root) =>
        (await root.get(Workspace, { workspace: parent })).removeWorkspace(
          { workspace: one },
          root,
        ),
      ctx,
    );
    for (let i = 0; i < 60 && (await saved(one)).names.length; i++)
      await delay(40);
    assert.deepEqual((await saved(one)).names, []);
    assert.deepEqual((await saved(two)).names, [example]);
  },
);
