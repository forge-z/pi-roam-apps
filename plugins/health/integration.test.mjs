import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import {
  BACKGROUND_CONTEXT as ctx,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testModelProvider,
  TEST_MODEL_PROVIDER,
  owner,
  person,
  callAnswer,
  ids,
} from "@earendil-works/pi-roam/v1/testing";
import { Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import {
  SessionWorkspace,
  SessionControl,
} from "@earendil-works/pi-roam/v1/sessions";
import { Gate, Review } from "./contract.ts";
import { empty, update } from "./core.ts";

test(
  "owner panel through the native worker: opt-in, transition history, cursors and loss of privacy",
  { timeout: 50000 },
  async (t) => {
    const dir = fileURLToPath(new URL("./", import.meta.url));
    const server = await testServer(
      { plugins: [dir, TEST_MODEL_PROVIDER] },
      ctx,
    );
    t.after(() => server.close(ctx));
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const workspace = await server.host.root(
      async (root) => (await root.get(Things, {})).pi({}, root),
      ctx,
    );
    const fail = callAnswer("codemode", { code: 'throw Error("example")' });
    const success = callAnswer("codemode", { code: 'return "not for export"' });
    const provider = await testModelProvider(
      server,
      {
        workspace,
        by: admin,
        script: [success, "Before", fail, fail, success, "After"],
      },
      ctx,
    );
    const { workspace: session } = await server.host.root(
      async (root) =>
        makeWorkspace(
          await root.get(Things, {}),
          SessionWorkspace,
          {
            workspace,
            name: "Synthetic",
            input: {
              model: { provider, model: ids.model("faux-1"), thinking: "off" },
            },
            by: { kind: "person", person: admin.person },
          },
          root,
        ),
      ctx,
    );
    const args = { session, panel: "fixture" };
    await assert.rejects(
      (await server.client(guest, ctx)).root(
        async (root) =>
          (await root.get(Review, args)).sample({ begin: true }, root),
        ctx,
      ),
    );
    const run = (requestId) =>
      server.host.root(async (root) => {
        const control = await root.get(SessionControl, { session });
        await control.send(
          {
            text: "Synthetic",
            author: { kind: "person", person: admin.person, name: "Test" },
            requestId,
          },
          root,
        );
        for (let i = 0; i < 120; i++) {
          await delay(100);
          const result = await control.answer({ entries: 30 }, root);
          if (
            result.state === "idle" &&
            result.answers.some((answer) => answer.text === requestId)
          )
            return;
        }
        assert.fail("No synthetic response");
      }, ctx);
    await run("Before");
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      await assert.rejects(
        (async () => (await root.get(Gate, { session })).scan({}, root))(),
      );
      const review = await root.get(Review, args);
      const sample = (begin = false) => review.sample({ begin }, root);
      await assert.rejects(sample());
      assert.deepEqual((await sample(true)).events, []);
      await run("After");
      const batch = await sample();
      assert.equal(batch.gap, false);
      assert.deepEqual(
        batch.events.map((e) => [e.source, e.failed]),
        [
          ["codemode", true],
          ["codemode", true],
          ["codemode", false],
        ],
      );
      assert.doesNotMatch(
        JSON.stringify(batch),
        /example|export|toolCallId|head|main/,
      );
      assert.deepEqual(
        update(empty(), batch).history.map((e) => e.state),
        ["recovered", "incident"],
      );
      assert.deepEqual((await sample()).events, []);
      await withTicks(
        await root.get(Workspace, { workspace: session }),
        "share",
      ).setRole(
        { party: { kind: "person", person: guest.person }, role: "viewer" },
        root,
      );
      await assert.rejects(sample());
      await assert.rejects(sample(true));
    }, ctx);
  },
);
