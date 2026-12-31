import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import { Review } from "./contract.ts";
import { blank } from "./core.ts";

test(
  "owner only, per-session isolation and conflicting writes",
  { timeout: 45000 },
  async (t) => {
    const dir = fileURLToPath(new URL("./", import.meta.url));
    const server = await testServer(
      { plugins: [dir, TEST_MODEL_PROVIDER] },
      ctx,
    );
    const cleanup = new AsyncDisposableStack();
    t.after(() => cleanup.disposeAsync());
    cleanup.defer(() => server.close(ctx));
    const open = async () => {
      const h = await testHarness(
        server,
        { plugins: [], settings: "agent thing" },
        ctx,
      );
      cleanup.defer(() => h.close(ctx));
      return h;
    };
    const here = await open();
    const other = await open();
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const review =
      (input, { session }) =>
      async (root) =>
        (await root.get(Review, { session })).change(input, root);
    const call = async (input, chat = here, who = admin) =>
      (await server.client(who, ctx)).root(review(input, chat), ctx);
    const get = { action: "get" };
    const make = (name) => ({
      action: "save",
      revision: 0,
      draft: { ...blank("Company"), name },
    });
    await assert.rejects(call(get, here, guest));
    await assert.rejects(call(make("Denied"), here, guest));
    await assert.rejects(
      server.host.root(review(get, here), ctx, {
        principal: { kind: "worker", session: here.session },
      }),
    );
    const pair = await Promise.all([
      call(make("Sample A")),
      call(make("Sample B")),
    ]);
    assert.equal(pair.filter((r) => r.message).length, 1);
    const { board } = await call(get);
    assert.equal(board.revision, 1);
    assert.equal(board.entries.length, 1);
    assert.deepEqual((await call(get, other)).board, {
      revision: 0,
      entries: [],
    });
    const foreign = await call(
      { action: "delete", revision: 0, id: board.entries[0].id },
      other,
    );
    assert.match(foreign.message, /not found/);
    assert.deepEqual((await call(get)).board, board);
    await assert.rejects(
      call({
        action: "save",
        revision: 1,
        draft: { ...blank("Deal"), name: "X", stage: "Bad" },
      }),
    );
    const batch = {
      action: "import",
      revision: 1,
      csv: "company,name,email,phone\nSample,Person,person@example.invalid,",
    };
    const imported = await call(batch);
    assert.equal(imported.message, "");
    assert.equal(imported.board.revision, 2);
    assert.match((await call(batch)).message, /Reload/);
    assert.match((await call({ ...batch, revision: 2 })).message, /Duplicate/);
    assert.deepEqual((await call(get)).board, imported.board);
    assert.deepEqual((await call(get, other)).board.entries, []);
    await (
      await server.client(admin, ctx)
    ).root(
      async (root) =>
        withTicks(
          await root.get(Workspace, { workspace: here.workspace }),
          "share",
        ).setRole(
          { party: { kind: "person", person: guest.person }, role: "viewer" },
          root,
        ),
      ctx,
    );
    await assert.rejects(call(get));
    await assert.rejects(call({ ...make("Blocked"), revision: 2 }));
    await assert.rejects(call(get, here, guest));
  },
);
