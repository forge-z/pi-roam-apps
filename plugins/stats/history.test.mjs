import assert from "node:assert/strict";
import test from "node:test";
import {
  BACKGROUND_CONTEXT as ctx,
  withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { scanHistory } from "./history.ts";

const at = Date.UTC(2031, 6, 1);
const day = 86400000;
const active = () => {};
const assistant = (fields) => ({
  kind: "pi.assistant",
  model: [{ role: "assistant", provider: "demo", timestamp: at, ...fields }],
});

// Generate just one page per call. Accept only the exact continuation we gave out.
function fixture(size, make) {
  let offset = 0, next;
  return {
    id: 1,
    async entries(query, limit, cursor, context) {
      assert.deepEqual(query, { order: "descending" });
      assert.equal(limit, 125);
      assert.equal(cursor, next);
      assert.equal(context, ctx);
      const items = Array.from({ length: Math.min(limit, size - offset) }, () => ({
        conversationId: 1,
        id: size - offset,
        ...make(offset++),
      }));
      next = offset < size ? { opaque: offset } : undefined;
      return { items, next };
    },
  };
}

test("rolling windows and exact costs, tokens and latency across native page boundaries", async () => {
  const tool = (durationMs) => ({
    kind: "pi.tool-result",
    model: [{ role: "toolResult", toolName: "demo", durationMs, timestamp: at }],
  });
  const make = (i) => {
    if (i === 0) return tool(8);
    if (i === 301) return tool(4);
    if (i === 302) return assistant({ timestamp: at - 90 * day - 1 });
    if (i === 303) return assistant({ timestamp: at + 1 });
    const odd = i % 2 === 1;
    return assistant({
      model: odd ? "first" : "second",
      timestamp: at - (odd ? 30 : 90) * day,
      durationMs: i,
      stopReason: i === 299 ? "error" : "stop",
      content: ["hidden-fixture"],
      usage: {
        totalTokens: odd ? 5 : 10,
        cost: { total: odd ? 0.5 : 0.25, totalFromProvider: odd },
      },
    });
  };
  const read = (period) => scanHistory(fixture(304, make), period, 2500, ctx, active, at);
  const d = await read("90d");
  assert.equal(d.pages, 3);
  assert.equal(d.scanned, 304);
  assert.equal(d.more, false);
  assert.equal(d.excluded, 1);
  assert.equal(d.earliest, at - 90 * day);
  assert.equal(d.latest, at);
  assert.equal(d.requests, 300);
  assert.equal(d.errors, 1);
  assert.deepEqual(d.time, { samples: 300, median: 150.5, p90: 270 });
  assert.deepEqual(d.tools[0].time, { samples: 2, median: 6, p90: 8 });
  assert.deepEqual(d.total, { count: 300, value: 2250 });
  assert.deepEqual(d.provider, { count: 150, value: 75 });
  assert.deepEqual(d.estimated, { count: 150, value: 37.5 });
  const [first, second] = d.models;
  assert.equal(first.name, "demo / first");
  assert.equal(first.errors, 1);
  assert.deepEqual(first.total, { count: 150, value: 750 });
  assert.deepEqual(first.time, { samples: 150, median: 150, p90: 269 });
  assert.deepEqual(first.provider, d.provider);
  assert.equal(first.estimated.count, 0);
  assert.deepEqual(second.time, { samples: 150, median: 151, p90: 270 });
  assert.deepEqual(second.estimated, d.estimated);
  assert.equal(second.provider.count, 0);
  assert.doesNotMatch(JSON.stringify(d), /hidden-fixture|opaque|conversationId/);
  const month = await read("30d");
  assert.equal(month.earliest, at - 30 * day);
  assert.equal(month.requests, 150);
  assert.deepEqual(month.models, [first]);
});

test("hard page and label bounds, with partial coverage even if timestamps look old", async () => {
  const main = fixture(10001, (i) => assistant({
    model: `m${i}`,
    timestamp: i < 125 ? at - 31 * day : at,
    durationMs: 1,
  }));
  const d = await scanHistory(main, "30d", 10000, ctx, active, at);
  assert.equal(d.more, true);
  assert.equal(d.pages, 80);
  assert.equal(d.scanned, 10000);
  assert.equal(d.time.samples, 9875);
  assert.equal(d.models.length, 65);
  assert.equal(d.models[0].name, "(additional labels)");
  assert.equal(d.models[0].count, d.requests - 64);
});

test("stop before inherited data; reject a stalled cursor", async () => {
  const fork = fixture(600, (i) => i < 140
    ? assistant({ model: "main" })
    : { ...assistant({ model: "parent" }), conversationId: 2 });
  const d = await scanHistory(fork, "sample", 2500, ctx, active, at);
  assert.equal(d.requests, 140);
  assert.equal(d.pages, 2);
  assert.equal(d.inherited, true);
  assert.doesNotMatch(JSON.stringify(d), /parent/);
  const stuck = fixture(600, () => ({ id: 1 }));
  await assert.rejects(scanHistory(stuck, "day", 2500, ctx, active, at), /advance/);
});

test("cancellation and main changes discard an in-flight page without another read", async () => {
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    const context = withAbortSignal(controller.signal, ctx);
    let changed = false, calls = 0;
    const check = () => {
      if (changed) throw Error("changed");
    };
    const main = {
      id: 1,
      async entries(_query, _limit, _cursor, received) {
        assert.equal(received, context);
        if (++calls === 2) {
          if (cancel) controller.abort();
          else changed = true;
        }
        return { items: [{ conversationId: 1, id: 100 - calls }], next: {} };
      },
    };
    await assert.rejects(
      scanHistory(main, "day", 2500, context, check, at),
      cancel ? { name: "AbortError" } : /changed/,
    );
    assert.equal(calls, 2);
  }
});

test("cache pairs cross pages but never cross the fork boundary", async () => {
  const main = fixture(150, (i) => {
    if (i < 124) return {};
    const message = assistant({
      model: "demo",
      stopReason: "stop",
      usage: { input: 10, cacheRead: 0, cacheWrite: 30 },
    });
    return i === 126 ? { ...message, conversationId: 2 } : message;
  });
  const d = await scanHistory(main, "day", 250, ctx, active, at);
  assert.equal(d.inherited, true);
  assert.equal(d.cache.pairs, 1);
  assert.equal(d.cache.reprocessed, 30);
});
