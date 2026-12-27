import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { channel } from "node:diagnostics_channel";
import { setTimeout as wait } from "node:timers/promises";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import { Review } from "./contract.ts";
test(
  "private opt-in, deduplicated background review, pause, clear and outsider denial",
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
          (await root.get(Review, { session: h.session })).change(input, root),
        ctx,
      );
    await assert.rejects(call({ action: "get" }, guest));
    let s = await call({ action: "get" });
    assert.equal(s.enabled, false);
    const act = async (action, extra = {}) =>
      (s = await call({ action, revision: s.revision, ...extra }));
    const taskBus = channel("forge.tasks.attention.v1"),
      alertBus = channel("forge.proactive.telegram.v1"),
      tick = channel("forge.scheduler.maintenance.v1");
    const counts = [];
    let returns = [];
    let seen = 0;
    const read = (q) =>
      q.offers.push(async () => {
        seen++;
        return { key: "synthetic", blocked: true, title: "Example" };
      });
    const send = (q) =>
      q.offers.push({
        target: "sample",
        returns: async () => returns,
        deliver: async (fn) => {
          const count = await fn();
          if (count) counts.push(count);
        },
      });
    taskBus.subscribe(read);
    alertBus.subscribe(send);
    t.after(() => {
      taskBus.unsubscribe(read);
      alertBus.unsubscribe(send);
    });
    const goals = channel("forge.goals.attention.v1");
    let checks = 0;
    const offer = (q) =>
      q.offers.push(async (session) => {
        checks++;
        if (session !== h.session) throw Error();
        return {
          outcome: "Unverified",
          due: "2029-12-31T00:00:00.000Z",
          overdue: true,
          criterion: "private",
        };
      });
    goals.subscribe(offer);
    t.after(() => goals.unsubscribe(offer));
    await act("enable");
    assert.equal(s.enabled, true);
    assert.equal(s.alerts, false);
    assert.equal(seen, 0);
    await act("tasksOn");
    await act("get");
    assert.equal(s.items[0]?.kind, "blocked");
    await act("alertsOn");
    assert.equal(s.alerts, true);
    assert.equal(checks, 0);
    await act("goalsOn");
    assert.equal(checks, 1);
    assert.deepEqual(s.objective, {
      outcome: "Unverified",
      due: "2029-12-31T00:00:00.000Z",
      overdue: true,
    });
    assert.equal(s.items.length, 1);
    const clock = t.mock.method(Date, "now", () =>
      Date.parse("2030-01-01T13:00:00Z"),
    );
    try {
      tick.publish(null);
      for (let i = 0; i < 90 && !counts.length; i++) await wait(40);
      assert.deepEqual(counts, [1]);
      tick.publish(null);
      await wait(100);
      assert.deepEqual(counts, [1]);
      assert.equal(checks, 1);
      await act("get");
      await act("add", {
        topic: "deadline",
        title: "Review",
        due: "2030-01-02T10:00",
        lead: "4",
        overdueAlert: true,
      });
      const manual = s.items.find((i) => i.kind === "deadline");
      assert.equal(manual.overdueAlert, true);
      assert.equal(manual.review, "2030-01-02T09:00:00.000Z");
      await act("cancelExtra", { id: manual.id });
      assert.equal(
        s.items.find((i) => i.kind === "deadline").overdueAlert,
        false,
      );
      await act("pause");
      assert.equal(s.paused, true);
      assert.equal(s.objective, undefined);
      const prior = checks;
      await act("get");
      assert.equal(checks, prior);
      goals.unsubscribe(offer);
      await act("resume");
      assert.equal(s.objective.outcome, "Unknown");
      await act("goalsOff");
      await act("returnsOn");
      assert.ok(s.returns);
      returns = [
        { kind: "uncertain", started: Date.now(), text: "must not cross" },
      ];
      await act("get");
      assert.equal(s.items.filter((i) => i.kind === "uncertain").length, 1);
      assert.ok(!JSON.stringify(s).includes("must not cross"));
      await act("alertsOff");
      assert.equal(s.returns, false);
      assert.ok(!s.items.some((i) => i.kind === "uncertain"));
      assert.equal(s.objective, undefined);
      await act("clear");
      assert.equal(s.enabled, false);
    } finally {
      clock.mock.restore();
    }
  },
);
