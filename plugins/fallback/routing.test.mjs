import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createAssistantMessageEventStream,
  fauxAssistantMessage,
  fauxToolCall,
  fauxText,
} from "@earendil-works/pi-roam/v1/worker";
import { routed } from "./routing.ts";
const quota = () =>
  fauxAssistantMessage([], {
    stopReason: "error",
    errorMessage: "usage_limit_reached",
  });
const answer = () => fauxAssistantMessage([fauxText("done")]);
const use = (code, id) =>
  fauxAssistantMessage([{ ...fauxToolCall("codemode", { code }), id }], {
    stopReason: "toolUse",
  });
function fixture() {
  const calls = [],
    controller = new AbortController(),
    plan = {
      thinking: "off",
      primary: { provider: "a", model: "one" },
      reserve: { provider: "b", model: "two" },
      revision: "example",
      enabled: true,
    };
  const f = {
    calls,
    controller,
    plan,
    history: [],
    first: quota(),
    second: answer(),
    partial: false,
    switched: false,
    after: () => {},
  };
  const ticket = {
    models: {
      getModel: (provider, id) => ({
        provider,
        id,
        contextWindow: 128000,
        maxTokens: 8192,
      }),
      streamSimple: (m, c, o) => {
        calls.push({ m, c, o });
        const out = createAssistantMessageEventStream();
        const result = m.provider === "a" ? f.first : f.second;
        if (f.partial)
          out.push({
            type: "text_delta",
            partial: answer(),
            contentIndex: 0,
            delta: "draft",
          });
        if (m.provider === "a") {
          c.messages.length = 0;
          f.after();
        }
        out.end(result);
        return out;
      },
    },
    policy: async () => structuredClone(plan),
    eligible: async () => f.history,
    usingReserve: () => f.switched,
    switchToReserve: () => (f.switched = true),
  };
  f.run = () =>
    routed(
      ticket,
      { messages: [{ role: "user", content: "sample" }] },
      {
        signal: controller.signal,
        headers: { test: "private" },
        apiKey: "fixture",
        env: { EXAMPLE: "fixture" },
      },
    ).result();
  return f;
}
test("fresh native provider options, preserved inputs and one reserve per generation", async () => {
  const f = fixture();
  assert.equal((await f.run()).stopReason, "stop");
  assert.equal(f.calls[1].c.messages.length, 1);
  for (const { o } of f.calls) {
    assert.ok(!o.headers && !o.apiKey && !o.env);
    assert.equal(o.maxRetries, 0);
  }
  await f.run();
  assert.deepEqual(
    f.calls.map((x) => x.m.provider),
    ["a", "b", "b"],
  );
});
test("cancel, partial output, stale or withdrawn consent, identical models and ambiguous tools never switch", async () => {
  for (const configure of [
    (f) => (f.after = () => f.controller.abort()),
    (f) => (f.partial = true),
    (f) => (f.after = () => (f.plan.revision = "new")),
    (f) => (f.after = () => (f.plan.enabled = false)),
    (f) => (f.plan.reserve = f.plan.primary),
    (f) => (f.history = undefined),
    (f) => (f.first.content = [fauxText("draft")]),
    (f) => (f.first.errorMessage = "429"),
    (f) => (f.first.errorMessage = "not authorized"),
    (f) => (f.first = answer()),
  ]) {
    const f = fixture();
    configure(f);
    await f.run();
    assert.equal(f.calls.length, 1);
  }
});
test("no reserve loop, duplicate call ID or exact replay with fresh ID", async () => {
  for (const result of [
    quota(),
    use("return 1", "new"),
    use("return 2", "prior"),
  ]) {
    const f = fixture();
    f.second = result;
    f.history = [use("return 1", "prior").content[0]];
    assert.equal((await f.run()).stopReason, "error");
    assert.equal(f.calls.length, 2);
  }
});
