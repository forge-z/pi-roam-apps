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
    const sessions = [];
    t.after(async () => {
      try {
        for (const h of sessions) await h.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    for (let i = 0; i < 2; i++)
      sessions.push(
        await testHarness(
          server,
          { plugins: [], settings: "agent thing" },
          ctx,
        ),
      );
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const call = async (input, which = 0, who = admin) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Review, { session: sessions[which].session })).change(
            input,
            root,
          ),
        ctx,
      );
    const get = { action: "get" };
    const make = (name) => ({
      action: "save",
      revision: 0,
      draft: { ...blank("Company"), name },
    });
    await assert.rejects(call(get, 0, guest));
    await assert.rejects(call(make("Denied"), 0, guest));
    const session = sessions[0].session;
    await assert.rejects(
      server.host.root(
        async (root) => (await root.get(Review, { session })).change(get, root),
        ctx,
        { principal: { kind: "worker", session } },
      ),
    );
    const pair = await Promise.all([
      call(make("Sample A")),
      call(make("Sample B")),
    ]);
    assert.equal(pair.filter((r) => r.message).length, 1);
    const { board } = await call(get);
    assert.equal(board.revision, 1);
    assert.equal(board.entries.length, 1);
    assert.deepEqual((await call(get, 1)).board, { revision: 0, entries: [] });
    const foreign = await call(
      { action: "delete", revision: 0, id: board.entries[0].id },
      1,
    );
    assert.match(foreign.message, /not found/);
    assert.deepEqual((await call(get)).board, board);
    await assert.rejects(
      call({
        ...make("X"),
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
    assert.deepEqual((await call(get, 1)).board.entries, []);
    await (
      await server.client(admin, ctx)
    ).root(
      async (root) =>
        withTicks(
          await root.get(Workspace, { workspace: sessions[0].workspace }),
          "share",
        ).setRole(
          { party: { kind: "person", person: guest.person }, role: "viewer" },
          root,
        ),
      ctx,
    );
    await assert.rejects(call(get));
    await assert.rejects(call({ ...make("Blocked"), revision: 2 }));
    await assert.rejects(call(get, 0, guest));
  },
);
