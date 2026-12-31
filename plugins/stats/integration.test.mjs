import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  Workspace,
  BACKGROUND_CONTEXT as ctx,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { setTimeout as wait } from "node:timers/promises";
import { Review, Gate } from "./contract.ts";
test(
  "owner-only native history past 250 entries; only server can reach worker",
  { timeout: 60000 },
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
      { plugins: [dir], settings: "agent thing" },
      ctx,
    );
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const call = async (
      who = admin,
      query = { period: "sample" },
      remote = Review,
    ) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(remote, { session: h.session })).read(query, root),
        ctx,
      );
    await assert.rejects(call(guest));
    await assert.rejects(
      call(admin, { period: "sample", main: "1", limit: 250 }, Gate),
    );
    assert.equal((await call()).requests, 0);
    // The server-routed worker (not the in-process harness's separate directory).
    const submit = async (messages) =>
      (await server.client(admin, ctx)).root(async (root) => {
        const chat = await root.get(AgentConversation, {
          session: h.session,
          conversation: "1",
        });
        for (const message of messages)
          await chat.submit(
            { parts: ["private-fixture"], whenBusy: "followUp", ...message },
            root,
          );
      }, ctx);
    await submit([{ requestId: "synthetic" }]);
    let report;
    for (let i = 0; i < 80; i++) {
      report = await call();
      if (report.requests) break;
      await wait(75);
    }
    assert.equal(report.total.count, 1);
    assert.ok(report.total.value > 0);
    assert.equal(report.requests, 1);
    assert.doesNotMatch(JSON.stringify(report), /private-fixture/);
    assert.equal((await call()).requests, 1);

    // Push the only response past the old cutoff with passive synthetic entries.
    await submit(
      Array.from({ length: 251 }, (_, i) => ({
        requestId: `passive-${i}`,
        to: "people",
      })),
    );
    const recent = await call();
    assert.equal(recent.scanned, 250);
    assert.equal(recent.more, true);
    assert.equal(recent.requests, 0);
    const deep = { period: "90d", limit: 2500 };
    const history = await call(admin, deep);
    assert.ok(history.scanned > 250);
    assert.equal(history.pages, 3);
    assert.equal(history.more, false);
    assert.equal(history.requests, 1);
    assert.deepEqual(history.total, report.total);
    assert.deepEqual(history.models[0].total, report.total);
    assert.deepEqual(history.time, report.time);
    assert.doesNotMatch(JSON.stringify(history), /private-fixture/);
    await assert.rejects(call(admin, { ...deep, limit: 10001 }));
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      const place = await root.get(Workspace, { workspace: h.session });
      await place.setRole(
        { party: { kind: "person", person: guest.person }, role: "viewer" },
        root,
      );
    }, ctx);
    await assert.rejects(call(admin, deep));
    await assert.rejects(call(guest, deep));
  },
);
