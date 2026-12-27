import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import test from "node:test";
import { followups } from "../plugins/telegram/follow.ts";
import { offerProactive } from "../plugins/telegram/proactive.ts";
import {
  empty,
  change,
  claim,
  observeReturns,
  view,
  hour,
} from "../plugins/proactive/core.ts";

test("an observed return becomes a review, never a duplicate dispatch", async (t) => {
  const start = Date.parse("2030-01-01T12:00Z");
  let now = start;
  const clock = t.mock.method(Date, "now", () => now);
  t.after(() => clock.mock.restore());
  const cfg = {
    followups: true,
    person: "owner",
    session: "test",
    user: "42",
    token: "fixture",
  };
  const signal = new AbortController().signal,
    verified = () => true;
  const data = empty();
  for (const action of ["alertsOn", "returnsOn"])
    assert.equal(
      change(data, { action, revision: data.revision }, null, start, "pin"),
      "",
    );
  const alerts = [];
  let attempts = 0,
    kind = "wait",
    state = { offset: 5, delivery: "sent", since: 1 };
  const pi = {
    taskState: async () => ({ idle: true }),
    watch: async () => ({
      check: async () => ({
        kind,
        text: kind === "reply" ? "private result" : "",
      }),
      close() {},
    }),
  };
  const api = {
    send: async (text) => alerts.push(text),
    peek: async () => [],
    completion: async () => {
      attempts++;
      throw Error("uncertain");
    },
  };
  const watch = followups(
    cfg,
    pi,
    api,
    async (s) => {
      state = s;
    },
    signal,
    verified,
    async () => true,
  );
  t.after(
    offerProactive(cfg, "pin", pi, api, async () => state, signal, verified),
  );
  const request = { session: cfg.session, person: cfg.person, offers: [] };
  channel("forge.proactive.telegram.v1").publish(request);
  const [source] = request.offers;
  const sweep = async () => {
    observeReturns(data, await source.returns(), now);
    await source.deliver(async () => claim(data, null, source.target, now));
  };
  await watch.arm({ started: start }, 5, state);
  await watch.tick(state);
  now += hour / 4 - 1;
  await sweep();
  assert.equal(view(data, null, now).items.length, 0);
  assert.equal(alerts.length, 0);
  now++;
  await sweep();
  assert.equal(alerts.length, 1);
  assert.equal(view(data, null, now).items[0].kind, "waiting");
  kind = "reply";
  await assert.rejects(watch.tick(state), /uncertain/);
  await watch.tick(state);
  await sweep();
  assert.equal(alerts.length, 1);
  assert.equal(view(data, null, now).items[0].kind, "uncertain");
  now += 4 * hour;
  await sweep();
  await sweep();
  assert.equal(alerts.length, 2);
  assert.equal(attempts, 1);
  assert.doesNotMatch(
    JSON.stringify([state, data, alerts]),
    /private result|fixture/,
  );
});
