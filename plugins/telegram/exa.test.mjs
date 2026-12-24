import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { reminders } from "./agenda.ts";
test("Exa count-only alerts require exact active identity and honor mute", async () => {
  const c = {
    session: "fixture",
    person: "tester",
    user: "synthetic",
    token: "stand-in",
  };
  const stop = new AbortController(),
    messages = [];
  let verified = true;
  const timer = reminders(
    c,
    { main: async () => true },
    { send: async (...args) => messages.push(args) },
    async () => ({ muted: true }),
    stop.signal,
    () => verified,
  );
  const offers = (patch = {}) => {
    const q = { session: c.session, person: c.person, ...patch, offers: [] };
    channel("forge.exa.telegram.v1").publish(q);
    return q.offers;
  };
  try {
    assert.equal(offers({ session: "another" }).length, 0);
    assert.equal(offers({ person: "other" }).length, 0);
    const [client] = offers();
    await client.send(2, false);
    assert.deepEqual(messages, [
      ["Exa · 2 new results. Open Exa → Monitors.", true],
    ]);
    verified = false;
    assert.equal(offers().length, 0);
    await client.send(3, false);
    assert.equal(messages.length, 1);
    verified = true;
    stop.abort();
    await client.send(3, false);
    assert.equal(messages.length, 1);
    assert.equal(offers().length, 0);
  } finally {
    stop.abort();
    await timer;
  }
});
