import test from "node:test";
import assert from "node:assert/strict";
import { initial, ingest, managed, parseEvent, receiver } from "./monitor.ts";
test("managed enrollment refuses custom callbacks, handles orphaned jobs without disclosing secrets", async () => {
  const create = (body, origin = "https://public.example") =>
    managed(
      { json: JSON.stringify({ body }), confirm: true },
      "stand-in",
      origin,
      async () => {
        throw Error("offline");
      },
      undefined,
      async () =>
        Response.json({ id: "synthetic", webhookSecret: "synthetic-only" }),
    );
  assert.match(
    (await create({ webhook: { url: "https://other.example" } })).status,
    /without a webhook/,
  );
  assert.match((await create({}, "")).status, /HTTPS/);
  const r = await create({});
  assert.match(r.status, /pause/);
  assert.equal(r.json, "");
});
test("bounded history preserves status and suppresses URL baselines and retries", () => {
  const feed = initial({ id: "test", status: "active" }, "paired");
  const event = (i) =>
    parseEvent(
      Buffer.from(
        JSON.stringify({
          object: "event",
          type: "monitor.run.completed",
          id: `event-${i}`,
          createdAt: new Date(i * 1000).toISOString(),
          data: {
            monitorId: "test",
            id: `run-${i}`,
            status: "completed",
            output: {
              results: [
                { hasChange: false },
                { hasChange: true, url: "https://docs.example" },
              ],
            },
          },
        }),
      ),
    );
  for (let i = 0; i < 25; i++) assert.equal(ingest(feed, event(i)).count, 1);
  assert.equal(feed.runs.length, 20);
  assert.equal(feed.runs[0].id, "run-24");
  assert.equal(ingest(feed, event(24)), false);
  ingest(feed, { ...event(30), type: "monitor.deleted", data: { id: "test" } });
  assert.equal(feed.status, "deleted");
  assert.equal(feed.target, "");
  assert.equal(ingest(feed, event(31)), false);
});
test("untrusted traffic is throttled before a vault lookup", async () => {
  const handle = receiver();
  for (let i = 0; i < 241; i++)
    assert.equal(
      (await handle({ headers: new Headers() }, () => assert.fail())).status,
      i === 240 ? 429 : 401,
    );
});
