import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { setTimeout as wait } from "node:timers/promises";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  TEST_MODEL_PROVIDER,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import { native, review, setting, subscribe } from "./fixtures.mjs";

async function bots(t, count) {
  const { server, admin, sessions } = await native(
    t,
    TEST_MODEL_PROVIDER,
    count,
  );
  const guest = await person(server, { name: "Guest" }, ctx);
  const call = async (i, input, by = admin) =>
    review(await server.client(by, ctx), sessions[i], input);
  return { sessions, guest, call };
}

const daytimeClock = (t) =>
  t.mock.method(Date, "now", () => Date.parse("2030-01-01T13:00:00Z"));

test(
  "private opt-in, deduplicated background review, pause, clear and outsider denial",
  { timeout: 40000 },
  async (t) => {
    const { sessions, guest, call: request } = await bots(t, 1);
    const call = (input, who) => request(0, input, who);
    await assert.rejects(call({ action: "get" }, guest));
    let s = await call({ action: "get" });
    assert.equal(s.enabled, false);
    const act = async (action, extra = {}) =>
      (s = await call({ action, revision: s.revision, ...extra }));
    const tick = channel("forge.scheduler.maintenance.v1");
    const counts = [];
    let returns = [];
    let seen = 0;
    subscribe(t, "forge.tasks.attention.v1", (q) =>
      q.offers.push(async () => {
        seen++;
        return { key: "synthetic", blocked: true, title: "Example" };
      }),
    );
    subscribe(t, "forge.proactive.telegram.v1", (q) =>
      q.offers.push({
        target: "sample",
        returns: async () => returns,
        deliver: async (fn) => {
          const count = await fn();
          if (count) counts.push(count);
        },
      }),
    );
    let checks = 0;
    const stopGoals = subscribe(t, "forge.goals.attention.v1", (q) =>
      q.offers.push(async (session) => {
        checks++;
        if (session !== sessions[0]) throw Error();
        return {
          outcome: "Unverified",
          due: "2029-12-31T00:00:00.000Z",
          overdue: true,
          criterion: "private",
        };
      }),
    );
    await act("enable");
    assert.equal(s.enabled, true);
    assert.equal(s.alerts, false);
    assert.equal(seen, 0);
    const local = (source, mode) =>
      act("chat", { source, mode, expected: s.settings.version });
    await local("tasks", "on");
    await act("get");
    assert.equal(s.items[0]?.kind, "blocked");
    await act("alertsOn");
    assert.equal(s.alerts, true);
    assert.equal(checks, 0);
    await local("goals", "on");
    assert.equal(checks, 1);
    assert.deepEqual(s.objective, {
      outcome: "Unverified",
      due: "2029-12-31T00:00:00.000Z",
      overdue: true,
    });
    assert.equal(s.items.length, 1);
    const clock = daytimeClock(t);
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
      stopGoals();
      await act("resume");
      assert.equal(s.objective.outcome, "Unknown");
      await local("goals", "off");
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

test(
  "native owner default, independent opt-out, stale panel and later private bot",
  { timeout: 45000 },
  async (t) => {
    const { sessions, guest, call } = await bots(t, 3);
    let beforeClaim;
    subscribe(t, "forge.proactive.telegram.v1", (q) => {
      const i = sessions.indexOf(q.session);
      if (i >= 0)
        q.offers.push({
          defaultsScope: "a".repeat(64),
          target: "sample-" + i,
          returns: async () => [],
          deliver: async (claim) => {
            if (i === 2 && beforeClaim) await beforeClaim(claim);
          },
        });
    });
    for (const i of [0, 1]) {
      const s = await call(i, { action: "enable", revision: 0 });
      await call(i, { action: "alertsOn", revision: s.revision });
    }
    const get = (i) => call(i, { action: "get" });
    const choice = (i, s, action, source, mode, who) =>
      call(i, setting(s, action, source, mode), who);
    const a = await get(0),
      b = await get(1);
    assert.ok(a.settings);
    assert.ok(!JSON.stringify(a.settings).includes("sample-"));
    assert.ok(!JSON.stringify(a.settings).includes("a".repeat(64)));
    assert.equal(a.settings.rows[0].levels[0].mode, "default");
    await assert.rejects(choice(0, a, "universal", "returns", "on", guest));
    const on = await choice(0, a, "universal", "returns", "on");
    assert.equal(on.message, "");
    assert.equal(on.returns, true);
    const stale = await choice(1, b, "universal", "goals", "on");
    assert.match(stale.message, /Refresh/);
    assert.equal(stale.goals, false);
    assert.equal((await get(1)).returns, true);
    let one = await choice(1, await get(1), "override", "returns", "off");
    assert.equal(one.returns, false);
    assert.equal(one.settings.rows[0].levels.at(-1).mode, "off");
    assert.equal((await get(0)).returns, true);
    assert.equal(
      (await choice(0, await get(0), "universal", "goals", "on")).goals,
      true,
    );
    one = await get(1);
    assert.equal(one.goals, true);
    assert.equal(one.returns, false);
    const future = await call(2, { action: "enable", revision: 0 });
    assert.equal(future.alerts, false);
    assert.equal(future.returns, false);
    assert.deepEqual(
      future.settings.rows.map((r) => r.source),
      ["tasks", "goals"],
    );
    const paired = await call(2, {
      action: "alertsOn",
      revision: future.revision,
    });
    assert.equal(paired.returns, true);
    assert.equal(paired.goals, true);
    assert.equal(
      (await choice(1, one, "override", "returns", "default")).returns,
      true,
    );
    const current = await get(1);
    const bypass = await call(1, {
      action: "returnsOff",
      revision: current.revision,
    });
    assert.ok(bypass.message);
    assert.equal(bypass.returns, true);
    const off = await call(1, {
      action: "alertsOff",
      revision: bypass.revision,
    });
    assert.deepEqual(
      off.settings.rows.map((r) => r.source),
      ["tasks", "goals"],
    );
    assert.equal(off.returns, false);
    assert.equal(off.goals, false);
    assert.equal((await get(0)).returns, true);
    await choice(0, await get(0), "universal", "returns", "off");
    assert.equal((await get(2)).returns, false);
    // A background tick resolves the universal policy without opening bot 3.
    // Disable the source after the offer, before the claim. Nothing is sent.
    subscribe(t, "forge.tasks.attention.v1", (q) =>
      q.offers.push(async (session) =>
        session === sessions[2]
          ? { key: "item", title: "Example", blocked: true }
          : null,
      ),
    );
    const clock = daytimeClock(t);
    try {
      const saved = await choice(0, await get(0), "universal", "tasks", "on");
      assert.ok(saved.tasks);
      const { promise, resolve } = Promise.withResolvers();
      beforeClaim = async (claim) => {
        const off = await choice(0, saved, "universal", "tasks", "off");
        resolve({ tasks: off.tasks, count: await claim() });
      };
      channel("forge.scheduler.maintenance.v1").publish(null);
      assert.deepEqual(await promise, { tasks: false, count: 0 });
      assert.equal((await get(2)).tasks, false);
    } finally {
      clock.mock.restore();
    }
  },
);
