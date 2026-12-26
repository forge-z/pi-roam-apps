import assert from "node:assert/strict";
import test from "node:test";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { aggregate } from "./core.ts";
function summarize(entries, more, period, at) {
  const report = aggregate(period, at);
  entries.forEach(report.record);
  return report.finish(1, more);
}
const at = Date.UTC(2031, 0, 10),
  hour = 3600000;
function assistant(fields = {}) {
  return {
    kind: "pi.assistant",
    model: [
      {
        role: "assistant",
        provider: "example",
        model: "small",
        timestamp: at,
        stopReason: "stop",
        ...fields,
      },
    ],
  };
}
const snapshot = (entries, period = "sample") =>
  summarize(entries, false, period, at);

test("coverage per counter; no double counting output and cache subsets or mixing cost sources", () => {
  const d = snapshot([
    assistant({
      usage: {
        totalTokens: 100,
        input: 25,
        output: 30,
        cacheRead: 20,
        cacheWrite: 25,
        reasoning: 15,
        imageOutput: 5,
        cacheWrite1h: 10,
        cost: { total: 0.125, totalFromProvider: true },
      },
    }),
    assistant({ usage: { input: 0, output: 4, cost: { total: 0.25 } } }),
    assistant({ usage: { cost: { total: 0, totalFromProvider: true } } }),
    assistant({ usage: { cost: { total: 0 }, reasoning: 0 } }),
    assistant(),
  ]);
  assert.equal(d.requests, 5);
  for (const [key, value, count] of [
    ["input", 25, 2],
    ["output", 34, 2],
    ["total", 100, 1],
    ["read", 20, 1],
    ["write", 25, 1],
    ["reasoning", 15, 2],
    ["image", 5, 1],
    ["longWrite", 10, 1],
    ["provider", 0.125, 2],
    ["estimated", 0.25, 1],
  ])
    assert.deepEqual(d[key], { count, value }, key);
});

test("timings use midpoint median and nearest-rank p90, never invalid samples", () => {
  const entries = Array.from({ length: 10 }, (_, i) =>
    assistant({ durationMs: 9 - i }),
  );
  const d = snapshot([
    ...entries,
    assistant({ durationMs: NaN, model: "large", stopReason: "aborted" }),
    assistant({ durationMs: -1, stopReason: "length" }),
    assistant({ durationMs: Infinity, stopReason: "deferred" }),
    assistant({
      usage: {
        input: -1,
        output: 2.5,
        totalTokens: Infinity,
        cost: { total: NaN },
      },
      stopReason: "error",
    }),
  ]);
  assert.deepEqual(d.time, { samples: 10, median: 4.5, p90: 8 });
  assert.deepEqual([d.errors, d.aborted, d.limited, d.deferred], [1, 1, 1, 1]);
  assert.deepEqual(d.models[0], {
    name: "example / small",
    count: 13,
    errors: 1,
    time: d.time,
    total: { count: 0, value: 0 },
    provider: { count: 0, value: 0 },
    estimated: { count: 0, value: 0 },
  });
  assert.deepEqual(d.models[1].time, { samples: 0 });
  assert.equal(
    d.total.count + d.input.count + d.output.count + d.estimated.count,
    0,
  );
});

test("rolling boundaries, invalid timestamps, limited page and replay exclusion", () => {
  const entries = [0, 1, 2, 24, 25, 168, 169, -1].map((hours) =>
    assistant({ timestamp: at - hours * hour }),
  );
  entries.push(assistant({ timestamp: 0 }), { ...assistant(), kind: "replay" });
  for (const [period, requests] of [
    ["hour", 2],
    ["day", 4],
    ["week", 6],
    ["sample", 7],
  ]) {
    const d = summarize(entries, true, period, at);
    assert.equal(d.requests, requests);
    assert.equal(d.excluded, 2);
    assert.equal(d.more, true);
    assert.equal(d.scanned, 10);
  }
  assert.equal(snapshot([]).time.median, undefined);
});

test("only top-level results and plugin input counts; no arguments, content, errors or author names", () => {
  const marker = "hidden-fixture";
  const plugin = inputDraft(
    { kind: "plugin", plugin: "demo", name: marker },
    marker,
    [],
  );
  const tool = {
    role: "toolResult",
    timestamp: at,
    toolName: "example",
    durationMs: 7,
    isError: true,
    details: marker,
    content: [marker],
    nestedCalls: { calls: [{ name: marker, arguments: { marker } }] },
  };
  const d = snapshot([
    {
      ...plugin.entry,
      model: [{ role: "user", timestamp: at, content: plugin.content }],
    },
    assistant({ content: [marker], errorMessage: marker }),
    { kind: "pi.tool-result", model: [tool] },
    {
      kind: "pi.tool-result",
      model: [{ ...tool, durationMs: 3, isError: false }],
    },
  ]);
  assert.equal(d.results, 2);
  assert.equal(d.toolErrors, 1);
  assert.equal(d.pluginInputs, 1);
  assert.deepEqual(d.tools, [
    {
      name: "example",
      count: 2,
      errors: 1,
      time: { samples: 2, median: 5, p90: 7 },
    },
  ]);
  assert.ok(!JSON.stringify(d).includes(marker));
});
