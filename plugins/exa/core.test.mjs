import test from "node:test";
import assert from "node:assert/strict";
import { panelDraft, prepare, run } from "./core.ts";
import { operations, template } from "./catalog.ts";
const key = "synthetic-only-key";
const request = (operation, payload) => ({
  operation,
  json: JSON.stringify(payload),
});
test("all catalog templates resolve only to documented paths; account changes require confirmation", () => {
  assert.equal(operations.length, 64);
  assert.equal(new Set(operations.map((o) => o.name)).size, 64);
  const reads = [
    "search",
    "getContents",
    "answer",
    "findSimilar",
    "websets-preview",
  ];
  for (const op of operations) {
    assert.equal(
      op.confirm,
      op.method !== "GET" && !reads.includes(op.name),
      op.name,
    );
    const v = template(op.name);
    for (const k in v.path) v.path[k] = "r_1";
    const input = request(op.name, v);
    if (op.confirm) assert.throws(() => prepare(input), /confirmation/);
    const r = prepare({ ...input, confirm: true });
    assert.equal(r.url.origin, "https://api.exa.ai");
    assert.equal(r.url.pathname, op.path.replace(/\{\w+\}/g, "r_1"));
    assert.equal(r.method, op.method);
    assert.equal(r.body, JSON.stringify(v.body));
    if (op.path.startsWith("/batches"))
      assert.equal(r.beta, "batches-2026-06-06");
  }
});
test("path traversal, arbitrary origins, malformed fields and header injection fail closed", () => {
  for (const id of [
    "",
    "..",
    "/../",
    "foo?key=other",
    "%2e%2e",
    "https://example.org",
    "a#frag",
    "a\\b",
  ])
    assert.throws(() => prepare(request("getAgentRun", { path: { id } })));
  for (const req of [
    { operation: "constructor" },
    { operation: "https://example.org" },
    { operation: "search", json: "oops" },
    request("answer", { body: { stream: true } }),
    request("listMonitors", { query: { key: "foo" } }),
    request("getContents", { body: {}, beta: "foo\r\nbar" }),
  ])
    assert.throws(() => prepare(req));
});
test("only the fixed Exa endpoint receives the key; redact errors and private payloads", async () => {
  let count = 0;
  const input = request("search", { body: { query: "solar panels" } });
  const result = await run(input, key, false, async (url, o) => {
    count++;
    assert.equal(String(url), "https://api.exa.ai/search");
    assert.equal(o.headers["x-api-key"], key);
    assert.equal(o.redirect, "error");
    assert.equal(JSON.parse(o.body).query, "solar panels");
    return Response.json({
      results: [{ url: "https://example.org", text: key }],
      secret: "hidden",
      webhookSecret: "hidden",
    });
  });
  assert.equal(count, 1);
  assert.equal(result.status, "ok");
  assert.doesNotMatch(result.json, /synthetic|hidden/);
  assert.match(result.json, /example.org/);
  for (const send of [
    async () => {
      throw Error(key);
    },
    async () => new Response(key, { status: 401 }),
    async () => new Response(key),
  ]) {
    const r = await run(input, key, true, send);
    assert.notEqual(r.status, "ok");
    assert.ok(!JSON.stringify(r).includes(key));
  }
});
test("one-time secrets stay out of agent requests, and large responses stop without retry", async () => {
  let sent = 0;
  const send = async () => {
    sent++;
    return new Response("x".repeat(3000001));
  };
  for (const operation of [
    "webhooks-create",
    "createMonitor",
    "imports-create",
  ]) {
    const input = { ...request(operation, { body: {} }), confirm: true };
    const result = await run(input, key, false, send);
    assert.match(result.status, /panel/);
  }
  assert.equal(sent, 0);
  const large = await run({ operation: "listAgentRuns" }, key, false, send);
  assert.match(large.status, /too large/);
  assert.equal(sent, 1);
});
test("Webset item follow-up carries the selected Webset into advanced JSON", () => {
  const operation = "websets-items-list";
  const draft = panelDraft(operation, "ws_selected");
  assert.equal(
    prepare(request(operation, draft)).url.pathname,
    "/websets/v0/websets/ws_selected/items",
  );
  assert.equal(panelDraft(operation, "").path.webset, "");
  assert.deepEqual(
    panelDraft("websets-items-get", "ambiguous"),
    template("websets-items-get"),
  );
});
test("pagination, monitor metadata and nested Websets requests use the documented encoding", () => {
  const query = { limit: 3, cursor: "a+b", metadata: { project: "demo tag" } };
  const r = prepare(request("listMonitors", { query }));
  assert.equal(r.url.searchParams.get("cursor"), "a+b");
  assert.equal(r.url.searchParams.get("metadata[project]"), "demo tag");
  const path = { webset: "ws_example", id: "sr_example" };
  assert.equal(
    prepare(request("websets-searches-get", { path })).url.pathname,
    "/websets/v0/websets/ws_example/searches/sr_example",
  );
});
