import { Availability } from "./plugin.ts";
import { ThingsList, until } from "@earendil-works/pi-roam/v1";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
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
import {
  callerKey,
  SessionAccess,
  Things,
  makeWorkspace,
} from "@earendil-works/pi-roam/v1/server";
import {
  SessionWorkspace,
  SessionControl,
} from "@earendil-works/pi-roam/v1/sessions";
import { Continuous, Gate, Resources, Review } from "./contract.ts";
import { empty, update } from "./core.ts";

test(
  "owner panel through the native worker: opt-in, transition history, cursors and loss of privacy",
  { timeout: 80000 },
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
    // Each call releases its page reference. No retained owner panel to drive the timer.
    const client = await server.client(admin, ctx);
    const control = (action, as = client) =>
      as.root(
        async (root) =>
          (await root.get(Continuous, { session })).control({ action }, root),
        ctx,
      );
    const visitor = await server.client(guest, ctx);
    // The server is in-process. Read only synthetic counters, never test hardware.
    let probes = 0;
    t.mock.method(os, "cpus", () => [
      {
        model: "private",
        times: {
          user: ++probes * 10,
          nice: 0,
          sys: 0,
          irq: 0,
          idle: probes * 30,
        },
      },
    ]);
    t.mock.method(os, "totalmem", () => 1024);
    t.mock.method(os, "freemem", () => 512);
    t.mock.method(fs, "statfs", async () => ({ blocks: 400, bfree: 100 }));
    for (const as of [visitor, server.host])
      await assert.rejects(
        as.root(
          async (root) =>
            (await root.get(Resources, { session })).read({}, root),
          ctx,
        ),
      );
    for (const action of ["start", "status", "stop"]) {
      await assert.rejects(control(action, visitor));
      await assert.rejects(control(action, server.host));
    }
    assert.equal((await control("status")).state, "off");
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
    assert.equal((await control("status")).state, "off");
    const initial = await control("start");
    assert.equal(initial.state, "running");
    assert.equal(initial.data.observed, 0);
    assert.deepEqual(initial.data.signals, {});
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      await assert.rejects(
        (async () => (await root.get(Gate, { session })).scan({}, root))(),
      );
      const review = await root.get(Review, args);
      const meter = await root.get(Resources, { session });
      const check = () => meter.read({}, root);
      const sample = (begin = false) => review.sample({ begin }, root);
      await assert.rejects(sample());
      assert.deepEqual((await sample(true)).events, []);
      assert.equal(probes, 0);
      const { at, ...reading } = await check();
      assert.ok(Number.isSafeInteger(at));
      assert.deepEqual(reading, { cpu: 25, ram: 50, disk: 75 });
      await run("After");
      // Leave the watch entirely alone for its first interval, then read only
      // the server snapshot. Allow a slow test worker time to answer.
      await delay(30000);
      let watched = await control("status");
      for (let i = 0; i < 50 && watched.data?.now === initial.data.now; i++) {
        await delay(100);
        watched = await control("status");
      }
      assert.equal(probes, 2); // Even a continuous watch never reads resources.
      assert.equal(watched.data.observed, 3);
      assert.deepEqual(
        watched.data.history.map((e) => e.state),
        ["recovered", "incident"],
      );
      assert.doesNotMatch(
        JSON.stringify(watched),
        /example|export|toolCallId|head|main|agent|session|owner/,
      );
      assert.deepEqual((await control("start")).data, watched.data);
      await assert.rejects(control("stop", visitor));
      assert.equal((await control("stop")).state, "off");
      assert.equal((await control("status")).data, undefined);
      assert.equal((await control("start")).data.observed, 0);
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
      const place = withTicks(
        await root.get(Workspace, { workspace: session }),
        "share",
      );
      const toggle = async (shown) =>
        (await server.client(admin, ctx)).root(async (root) => {
          const workspace = session;
          const marker = await root.get(ThingsList, {
            workspace,
            kind: Availability.name,
            from: "",
          });
          const { rows } = await until(
            marker.list,
            (v) => v.rows.length > 0,
            root,
          );
          await withTicks(
            await root.get(Workspace, { workspace }),
            "hide",
          ).hideThing({ thing: rows[0].thing, shown }, root);
        }, ctx);
      await toggle(false);
      await assert.rejects(check());
      await assert.rejects(sample(true));
      await assert.rejects(control("status"));
      await assert.rejects(control("start"));
      await toggle(true);
      assert.equal((await control("status")).state, "off");
      await control("start");
      const party = { kind: "person", person: guest.person };
      // Revoke even when sharing is undone between two background checks,
      // without any Health request while the session is shared.
      await place.setRole({ party, role: "viewer" }, root);
      await place.setRole({ party, role: "none" }, root);
      assert.equal((await control("status")).state, "off");
      await place.unsetRole({ party }, root);
      await control("start");
      const access = await root.get(SessionAccess, {
        session,
        callerKey: callerKey(admin),
      });
      const thing = access.answer.value.agentThing;
      await place.setRole({ party, thing, role: "viewer" }, root);
      await assert.rejects(check());
      await assert.rejects(control("status"));
      await assert.rejects(control("start"));
      await place.unsetRole({ party, thing }, root);
      assert.equal((await control("status")).state, "off");
      await place.setRole({ party, role: "viewer" }, root);
      await assert.rejects(check());
      assert.equal(probes, 2);
      await assert.rejects(control("start"));
      await assert.rejects(control("status"));
      await assert.rejects(sample());
      await assert.rejects(sample(true));
    }, ctx);
  },
);
