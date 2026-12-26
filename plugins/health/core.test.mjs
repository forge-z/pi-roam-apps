import test from "node:test";
import assert from "node:assert/strict";
import { ToolResultEntry, ResetEntry } from "@earendil-works/pi-roam/v1";
import { empty, historyLimit, status, update, windowMs } from "./core.ts";
import { limit, project } from "./projection.ts";

const event = (at, failed = true, source = "read") => ({ at, failed, source });
const batch = (...events) => ({
  now: events.at(-1)?.at ?? 0,
  events,
  gap: false,
  skipped: 0,
});
const entry = (id, source = "read", timestamp = id) => ({
  id,
  kind: ToolResultEntry.kind,
  model: [{ role: "toolResult", toolName: source, timestamp, isError: true }],
});

test("independent streaks, inclusive threshold and transition-only history", () => {
  const start = empty();
  const first = update(start, batch(event(1), event(2, true, "bash")));
  assert.equal(first.history.length, 0);
  assert.equal(first.signals.read.state, "error");
  const second = update(
    first,
    batch(
      event(1 + windowMs),
      event(2 + windowMs),
      event(3 + windowMs, false),
      event(4 + windowMs, false),
    ),
  );
  assert.deepEqual(second.history, [
    { source: "read", at: 3 + windowMs, state: "recovered" },
    { source: "read", at: 1 + windowMs, state: "incident" },
  ]);
  assert.equal(second.signals.read.state, "success");
  assert.equal(first.history.length, 0);
});

test("unknown is not success or recovery; expiry, success and discontinuities reset a streak", () => {
  assert.equal(status(undefined, 1), "unknown");
  const one = update(empty(), batch(event(1)));
  assert.equal(status(one.signals.read, windowMs + 2), "unknown");
  assert.equal(update(one, batch(event(windowMs + 2))).history.length, 0);
  assert.equal(update(one, batch(event(2, false), event(3))).history.length, 0);
  assert.equal(
    update(one, { ...batch(event(2)), gap: true }).history.length,
    0,
  );
  const incident = update(one, batch(event(2)));
  const stale = update(incident, { ...batch(), now: windowMs + 3 });
  assert.equal(status(stale.signals.read, stale.now), "unknown");
  assert.equal(stale.history.length, 1);
  assert.equal(
    update(stale, batch(event(stale.now + 1, false))).signals.read.state,
    "recovered",
  );
  const backwards = update(incident, { ...batch(event(1)), now: 3 });
  assert.equal(backwards.gaps, 1);
  assert.equal(backwards.signals.read, undefined);
});

test("bounded history and tied timestamps", () => {
  let state = empty();
  for (let i = 1; i <= 100; i++)
    state = update(state, batch(event(i), event(i), event(i, false)));
  assert.equal(state.history.length, historyLimit);
  assert.equal(state.history[0].at, 100);
  assert.equal(state.history[0].state, "recovered");
  assert.equal(state.observed, 300);
});

test("native metadata only, no arbitrary labels, content access, replay or pre-opt-in events", () => {
  const one = entry(1);
  const two = entry(2);
  Object.defineProperty(two.model[0], "content", {
    get() {
      throw Error("No content reads");
    },
  });
  two.model[0].details = { example: "private" };
  two.model[0].toolCallId = "private";
  const page = [entry(3, "private"), two, one];
  const sample = project(page, 1, 3);
  assert.deepEqual(sample, {
    events: [event(2)],
    head: 3,
    skipped: 1,
    now: 3,
    gap: false,
  });
  assert.deepEqual(project(page, sample.head, 3).events, []);
});

test("resets, malformed results, missing anchors and overflow mark coverage gaps", () => {
  for (const bad of [
    { kind: ResetEntry.kind, id: 2 },
    entry(2, "read", 10),
    entry(2, "read", NaN),
    { id: 2, kind: ToolResultEntry.kind },
  ]) {
    const sample = project([entry(3), bad, entry(1)], 0, 3);
    assert.equal(sample.gap, true);
    assert.deepEqual(sample.events, [event(3)]);
  }
  assert.equal(project([entry(4)], 1, 5).gap, true);
  const full = Array.from({ length: limit + 1 }, (_, i) =>
    entry(limit + 1 - i),
  );
  assert.equal(project(full, 1, limit + 1).gap, false);
  const truncated = project(full, 0, limit + 1);
  assert.equal(truncated.gap, true);
  assert.equal(truncated.events.length, limit);
  assert.equal(truncated.events[0].at, 2);
});
