import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { offerGoals } from "./goals.ts";
test("only fixed goal outcomes reach the verified private main; mute, quiet, cancellation and changed grants suppress notices", async (t) => {
  const c = { session: "fixture", person: "owner" },
    sent = [],
    ctrl = new AbortController();
  let main = "main",
    verified = true,
    muted = false;
  const stop = offerGoals(
    c,
    "target",
    { privateMain: async () => main },
    { send: async (text) => sent.push(text) },
    async () => ({ muted }),
    ctrl.signal,
    () => verified,
  );
  t.after(stop);
  const offers = (patch = {}) => {
    const q = { ...c, ...patch, offers: [] };
    channel("forge.goals.telegram.v1").publish(q);
    return q.offers;
  };
  assert.equal(offers({ session: "other" }).length, 0);
  assert.equal(offers({ person: "other" }).length, 0);
  const [o] = offers();
  const send = (status = "Completed", current = true) =>
    o.send("main", status, () => current);
  await send("Active");
  await send("Arbitrary text");
  await send("Blocked", false);
  muted = true;
  await send();
  muted = false;
  main = "other";
  await send();
  main = "main";
  verified = false;
  await send();
  verified = true;
  const clock = t.mock.method(Date, "now", () =>
    Date.parse("2030-01-01T13:00Z"),
  );
  c.quiet = { zone: "UTC", start: 0, end: 23 };
  await send();
  delete c.quiet;
  clock.mock.restore();
  assert.equal(sent.length, 0);
  await send();
  await send("Blocked");
  assert.equal(sent.length, 2);
  assert.match(sent[0], /complete/);
  assert.match(sent[1], /Blocked/);
  ctrl.abort();
  await send();
  assert.equal(sent.length, 2);
  stop();
  assert.equal(offers().length, 0);
});
