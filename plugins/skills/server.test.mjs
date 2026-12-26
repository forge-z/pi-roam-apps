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
import { Library } from "./contract.ts";
test(
  "private library, stale write and outsider denial",
  { timeout: 40000 },
  async (t) => {
    const dir = fileURLToPath(new URL("./", import.meta.url));
    const server = await testServer(
      { plugins: [dir, TEST_MODEL_PROVIDER] },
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
      { plugins: [], settings: "agent thing" },
      ctx,
    );
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const call = async (input, who = admin) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Library, { session: h.session })).change(input, root),
        ctx,
      );
    await assert.rejects(call({ action: "list" }, guest));
    const draft = {
      name: "review-batch",
      description: "Review a batch",
      triggers: "review batch",
      body: "Check each item.",
    };
    assert.deepEqual((await call({ action: "list" })).items, []);
    const { selected: id } = await call({ action: "create", draft });
    assert.ok(id);
    await assert.rejects(call({ action: "delete", id, revision: 1 }, guest));
    const saves = await Promise.all(
      ["First", "Second"].map((body) =>
        call({ action: "save", id, revision: 1, draft: { ...draft, body } }),
      ),
    );
    assert.equal(saves.filter((s) => s.message).length, 1);
    assert.equal(
      (await call({ action: "open", id })).history[0].draft.body,
      draft.body,
    );
    const s = await call({ action: "restore", id, revision: 2, target: 1 });
    assert.equal(s.items[0].head.revision, 3);
    assert.equal(s.items[0].head.draft.body, draft.body);
    assert.deepEqual(
      (await call({ action: "delete", id, revision: 3 })).items,
      [],
    );
    await server.host.root(
      async (root) =>
        withTicks(
          await root.get(Workspace, { workspace: h.workspace }),
          "share",
        ).setRole(
          { party: { kind: "person", person: guest.person }, role: "viewer" },
          root,
        ),
      ctx,
      { principal: admin },
    );
    await assert.rejects(call({ action: "list" }));
    await assert.rejects(call({ action: "create", draft }));
  },
);
