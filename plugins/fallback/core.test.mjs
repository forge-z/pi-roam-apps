import { test } from "node:test";
import assert from "node:assert/strict";
import { interactive, exhausted, limitEvent } from "./core.ts";
test("only explicit allowance signals; ambiguous Codex hints and billing do not qualify", () => {
  for (const v of [
    "Monthly usage limit reached",
    "usage_limit_reached",
    'OpenAI API error (429): {"error":{"code":"subscription_sharing_usage_limit_exceeded"}}',
    '429: {"error":{"code":"subscription_sharing_usage_limit_exceeded"}}',
    '{"error":{"type":"GoUsageLimitError"}}',
  ])
    assert.ok(exhausted(v));
  for (const v of [
    undefined,
    "429",
    "rate_limit_exceeded",
    "You have hit your ChatGPT usage limit.",
    "401",
    "insufficient_quota",
    "timeout",
    "aborted",
    "billing",
    '{"error":{"code":"rate_limit_exceeded","message":"usage_limit_reached"}}',
    "text usage_limit_reached",
    "x".repeat(5000),
  ])
    assert.equal(exhausted(v), false);
});
test("interactive authors only; no scheduler, bot impersonation or missing owner tags", () => {
  const a = {
      kind: "plugin",
      plugin: "forge.telegram",
      name: "Telegram 4/5 @owner:6",
    },
    key = "inputs:plugin:forge.telegram:telegram:4:5";
  assert.ok(interactive(a, "owner", key));
  assert.ok(interactive({ kind: "person", person: "owner" }, "owner"));
  for (const v of [
    undefined,
    { kind: "person", person: "guest" },
    { ...a, plugin: "forge.goals" },
    { ...a, name: "Telegram 4/5" },
    { ...a, name: "Scheduled task" },
    { ...a, kind: "agent" },
  ])
    assert.ok(!interactive(v, "owner", key));
  assert.ok(!interactive(a, "other", key));
  assert.ok(!interactive(a, "owner", key + "0"));
});

test("only explicit terminal provider codes, never arbitrary stream text", () => {
  assert.ok(
    limitEvent({
      type: "response.failed",
      response: { error: { code: "usage_limit_reached" } },
    }),
  );
  assert.ok(limitEvent({ type: "error", code: "usage_limit_reached" }));
  assert.ok(
    !limitEvent({
      type: "response.output_text.delta",
      code: "usage_limit_reached",
    }),
  );
  assert.ok(!limitEvent({ type: "error", code: "rate_limit_exceeded" }));
});
