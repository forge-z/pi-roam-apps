import { test } from "node:test";
import assert from "node:assert/strict";
import { windows, status } from "./official.ts";
const now = Date.UTC(2030, 0, 1),
  reset = now / 1000 + 3600;
test("Codex quota snapshot, zero preserved and unrelated buckets ignored", () => {
  const rateLimits = {
    primary: { usedPercent: 0, resetsAt: reset, windowDurationMins: 300 },
    secondary: { usedPercent: 60, windowDurationMins: 10080 },
    planType: "discard",
  };
  const rows = windows("ChatGPT", { rateLimits }, now);
  assert.deepEqual(rows, [
    { label: "5h", used: 0, reset: reset * 1000, minutes: 300 },
    { label: "Weekly", used: 60 },
  ]);
  assert.match(
    status("ChatGPT", rows, "UTC", now),
    /5h ▱{10} 0% · resets 01 Jan.*01:00/,
  );
  assert.deepEqual(
    windows(
      "ChatGPT",
      { rateLimits: { ...rateLimits, limitId: "other" } },
      now,
    ),
    [],
  );
});
test("Claude Code uses plan limits, never context fill or transcript metadata", () => {
  const rows = windows(
    "Claude",
    {
      context_window: { used_percentage: 70 },
      rate_limits: { seven_day: { used_percentage: 33, resets_at: reset } },
      other: "discard",
    },
    now,
  );
  assert.deepEqual(rows, [
    { label: "Weekly", used: 33, reset: reset * 1000, minutes: 10080 },
  ]);
  assert.equal(status("Claude", rows, "UTC", reset * 1000), "");
});
test("missing or invalid quota is not a zero", () => {
  for (const data of [
    null,
    {},
    { rate_limits: { five_hour: { used_percentage: 150 } } },
  ])
    assert.equal(status("Claude", windows("Claude", data)), "");
});
test("rejects non-plan buckets, expired counters and malformed percentages", () => {
  for (const usedPercent of [NaN, Infinity, null, false, 101, -1, "1"])
    assert.deepEqual(
      windows("ChatGPT", { rateLimits: { primary: { usedPercent } } }),
      [],
    );
  for (const resets_at of ["invalid", 0, now / 1000, Infinity])
    assert.deepEqual(
      windows(
        "Claude",
        { rate_limits: { five_hour: { used_percentage: 99, resets_at } } },
        now,
      ),
      [],
    );
});
