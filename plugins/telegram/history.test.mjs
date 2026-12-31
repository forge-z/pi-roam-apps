import assert from "node:assert/strict";
import test from "node:test";
import { channel } from "node:diagnostics_channel";
import { reminders } from "./agenda.ts";
import { taskTick } from "./tasks.ts";

test("history is read-only, private, and revoked with the verified listener", async () => {
  const c = {
    person: "owner",
    session: "room",
    user: "1",
    token: "bridge:fixture",
  };
  const stop = new AbortController();
  let trusted = true,
    privateMain = true;
  const worker = reminders(
    c,
    { privateMain: async () => (privateMain ? "main" : undefined) },
    {},
    async () => ({}),
    stop.signal,
    () => trusted,
  );
  const read = (person = c.person, session = c.session) => {
    const q = { op: "history", session, person, offers: [] };
    channel("forge.telegram.scheduler.v1").publish(q);
    assert.equal(q.call, undefined);
    return q.offers;
  };
  try {
    assert.deepEqual(read("guest"), []);
    assert.deepEqual(read("owner", "away"), []);
    const [offer] = read();
    assert.equal(await offer.check(), true);
    assert.ok(!offer.scope.includes("fixture"));
    privateMain = false;
    assert.equal(await offer.check(), false);
    privateMain = true;
    trusted = false;
    assert.deepEqual(read(), []);
    assert.equal(await offer.check(), false);
    trusted = true;
    const pending = offer.check();
    stop.abort();
    assert.equal(await pending, false);
  } finally {
    stop.abort();
    await worker;
  }
  assert.deepEqual(read(), []);
});
for (const type of [
  "isolated",
  "main",
  "uncertain",
  "inbox",
  "inbox-uncertain",
])
  test("history cannot cause a second dispatch: " + type, async () => {
    const events = [],
      sent = [];
    let calls = 0;
    const start = async () => {
      calls++;
      if (type.endsWith("uncertain")) throw Error();
      return "lane";
    };
    const inbox = type.startsWith("inbox");
    const record = (value) => {
      events.push(value);
      throw Error("Storage unavailable");
    };
    const tick = taskTick(
      {
        taskState: async () => ({ main: "main", idle: true }),
        launch: start,
        send: start,
        inspect: async () => ({ kind: "reply", text: "reply" }),
      },
      (q) => {
        if (q.op === "due") return !inbox;
        if (q.op === "claimTask")
          return {
            ticket: 2,
            id: 1,
            isolated: type !== "main",
            prompt: "fixture",
            dispatched: () => record("dispatched"),
          };
        if (q.op === "finish") return true;
      },
      async (body) => sent.push(body),
      new AbortController().signal,
      () => true,
      async () => ({
        claim: () => true,
        main: "main",
        text: "start",
        send: async (body) => sent.push(body),
        current: async () => true,
        ack: () => events.push("ack"),
        settle: record,
      }),
    );
    await tick(1);
    if (!type.endsWith("uncertain")) await tick(2);
    assert.equal(calls, 1);
    assert.equal(sent.length, 1);
    assert.deepEqual(
      events,
      inbox
        ? type.endsWith("uncertain")
          ? ["unconfirmed"]
          : ["ack", "answered"]
        : type === "uncertain"
          ? []
          : ["dispatched"],
    );
  });
