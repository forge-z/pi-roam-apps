import test from "node:test";
import assert from "node:assert/strict";
import { pace } from "./pace.ts";
import { windows, status } from "./official.ts";

const hour = 3600000;
const at = Date.UTC(2030, 2, 1);
const reset = at + 3 * hour;
const codex = (minutes, used = 50) =>
  windows(
    "ChatGPT",
    {
      rateLimits: {
        primary: {
          usedPercent: used,
          windowDurationMins: minutes,
          resetsAt: reset / 1000,
        },
      },
    },
    at,
  )[0];

test("explicit duration and sample time drive pace, not time of display or cache refresh", () => {
  const row = codex(300);
  const expected = {
    elapsedPercent: 40,
    pointsPerHour: 25,
    atReset: 100,
    limitAt: at + 2 * hour,
  };
  assert.deepEqual(pace(row, at, at), expected);
  assert.deepEqual(pace(row, at, at + 60000), expected);
  assert.equal(pace(row, at, reset), undefined);
  assert.equal(pace(row, at, at - 1), undefined);
  assert.doesNotMatch(
    status("ChatGPT", [row], "UTC", at),
    /est\.|pace|points|limit/i,
  );
});

test("zero, full, below and exactly on pace do not project false early exhaustion", () => {
  for (const [used, atReset] of [
    [0, 0],
    [20, 50],
    [40, 100],
    [100, 100],
  ]) {
    const p = pace(codex(300, used), at, at);
    assert.equal(p.atReset, atReset);
    assert.equal(p.limitAt, undefined);
  }
});

test("Claude uses official bucket identity; custom explicit Codex durations also work", () => {
  const rows = windows(
    "Claude",
    {
      rate_limits: {
        five_hour: { used_percentage: 30, resets_at: reset / 1000 },
        seven_day: { used_percentage: 10, resets_at: (at + 84 * hour) / 1000 },
      },
    },
    at,
  );
  assert.equal(pace(rows[0], at, at).atReset, 75);
  assert.equal(pace(rows[1], at, at).atReset, 20);
  assert.equal(pace(codex(360), at, at).elapsedPercent, 50);
});

test("never guess from labels, invalid windows, missing resets or partial first minute", () => {
  for (const duration of [
    undefined,
    null,
    "300",
    NaN,
    Infinity,
    -1,
    2.5,
    0,
    1e30,
    179,
    180,
  ]) {
    const row = codex(duration);
    assert.equal(row.used, 50);
    assert.equal(pace({ ...row, label: "5h" }, at, at), undefined);
  }
  const valid = codex(300);
  for (const changes of [
    { reset: undefined },
    { minutes: 0 },
    { used: -1 },
    { used: 101 },
    { used: NaN },
  ])
    assert.equal(pace({ ...valid, ...changes }, at, at), undefined);
  assert.equal(pace(valid, at - 2 * hour + 59999, at), undefined);
});

test("an exactly proportional fractional window reaches the cap at reset, not before", () => {
  const row = {
    label: "Primary",
    used: 29,
    minutes: 100,
    reset: at + 71 * 60000,
  };
  assert.equal(pace(row, at, at).limitAt, undefined);
  assert.equal(pace(row, at, at).atReset, 100);
});
