import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { offerProactive } from "./proactive.ts";
test("verified and idle only, muted defers, opaque count, abort and unsubscribe", async (t) => {
  const c = { person: "test", session: "fixture" },
    stop = new AbortController();
  let verified = false,
    idle = false,
    muted = true,
    claims = 0;
  const sent = [];
  const remove = offerProactive(
    c,
    "target",
    { taskState: async () => ({ idle }) },
    { send: async (msg) => sent.push(msg) },
    async () => ({ muted }),
    stop.signal,
    () => verified,
  );
  const offers = (args = {}) => {
    const q = { ...c, ...args, offers: [] };
    channel("forge.proactive.telegram.v1").publish(q);
    return q.offers;
  };
  const claim = async () => {
    claims++;
    return 2;
  };
  try {
    assert.equal(offers().length, 0);
    verified = true;
    assert.equal(offers({ person: "other" }).length, 0);
    assert.equal(offers({ session: "other" }).length, 0);
    const [o] = offers();
    await o.deliver(claim);
    idle = true;
    await o.deliver(claim);
    assert.equal(claims, 0);
    muted = false;
    c.quiet = { zone: "UTC", start: 0, end: 23 };
    const clock = t.mock.method(Date, "now", () =>
      Date.parse("2030-01-01T13:00:00Z"),
    );
    try {
      await o.deliver(claim);
      assert.equal(claims, 0);
    } finally {
      clock.mock.restore();
    }
    delete c.quiet;
    await o.deliver(claim);
    assert.deepEqual(sent, [
      "Pi Proactive · 2 follow-ups to review. Open Proactive in Pi Roam.",
    ]);
    stop.abort();
    await o.deliver(claim);
    assert.equal(claims, 1);
  } finally {
    remove();
  }
});

test("return source exposes only timing and outcome on its exact live binding", async (t) => {
  const cfg = { session: "private", person: "owner", followups: true };
  const stop = new AbortController();
  let state = {
    watching: 100,
    issue: { started: 50, kind: "uncertain", body: "hidden" },
    pending: { tag: "hidden" },
  };
  const close = offerProactive(
    cfg,
    "pin",
    {},
    {},
    async () => state,
    stop.signal,
    () => true,
  );
  t.after(close);
  const q = { session: cfg.session, person: cfg.person, offers: [] };
  channel("forge.proactive.telegram.v1").publish(q);
  const source = q.offers[0].returns;
  assert.deepEqual(await source(), [
    { started: 100, kind: "waiting" },
    { started: 50, kind: "uncertain" },
  ]);
  state = {
    ...state,
    delivery: "follow-up dispatching",
    returnAttempt: Date.now(),
  };
  assert.equal(await source(), undefined);
  state.returnAttempt -= 61000;
  assert.equal((await source()).length, 2);
  stop.abort();
  assert.equal(await source(), undefined);
});

test("same-owner account comparison separates users without exposing their identifiers", (t) => {
  const account = (session, user, person = "owner") => {
    const c = { session, user, person };
    t.after(
      offerProactive(
        c,
        "pin",
        {},
        {},
        async () => ({}),
        new AbortController().signal,
        () => true,
      ),
    );
    const q = { session, person: c.person, offers: [] };
    channel("forge.proactive.telegram.v1").publish(q);
    assert.equal(q.offers.length, 1);
    return q.offers[0].defaultsScope;
  };
  const same = account("one", "first-example");
  assert.match(same, /^[a-f0-9]{64}$/);
  assert.notEqual(account("four", "first-example", "different"), same);
  assert.equal(account("two", "first-example"), same);
  assert.notEqual(account("three", "other-example"), same);
  assert.doesNotMatch(same, /first-example|owner/);
});
