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
  "only owner can request aggregates, only server can reach worker",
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
    const call = async (who = admin, remote = Review) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(remote, { session: h.session })).read(
            remote === Gate
              ? { period: "sample", main: "1" }
              : { period: "sample" },
            root,
          ),
        ctx,
      );
    await assert.rejects(call(guest));
    await assert.rejects(call(admin, Gate));
    assert.equal((await call()).requests, 0);
    // The server-routed worker (not the in-process harness's separate directory).
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      const chat = await root.get(AgentConversation, {
        session: h.session,
        conversation: "1",
      });
      await chat.submit(
        {
          parts: ["private-fixture"],
          requestId: "synthetic",
          whenBusy: "followUp",
        },
        root,
      );
    }, ctx);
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
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      const place = await root.get(Workspace, { workspace: h.session });
      await place.setRole(
        { party: { kind: "person", person: guest.person }, role: "viewer" },
        root,
      );
    }, ctx);
    await assert.rejects(call(admin));
    await assert.rejects(call(guest));
  },
);
