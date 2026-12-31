import test from "node:test";
import assert from "node:assert/strict";
import { edit } from "./store.ts";
import { ownerOnly } from "./plugin.ts";
import { repository, MAX_ITEMS, MAX_REPOS, MAX_TITLE } from "./contract.ts";
import { readPublic, MAX_BYTES } from "./github.ts";

const repo = "sample/project";
const issue = (number = 1) => ({
  number,
  title: "Example",
  state: "open",
  updated_at: "2024-05-03T17:18:19Z",
});
const read = (response) => readPublic(repo, undefined, async () => response);

test("strict public names, bounded list and no outbound calls for unsafe input", async () => {
  let calls = 0;
  for (const input of [
    "",
    "-a/b",
    "a-/b",
    "a--b/c",
    "a_b/c",
    "org/a.git",
    "foo/x\n",
    "a/b c",
    "org/foo/bar",
    "org/../path",
    "org/.",
    "org/..",
    "user@domain/a",
    "foo/a?b",
    "foo/a#b",
    "org/x%2F..",
    "org/ghp_sample",
    "org/β",
    "org/a\\b",
    "https://github.com/a/b",
    "a".repeat(40) + "/b",
    "a/" + "b".repeat(101),
  ]) {
    assert.equal(repository(input), undefined);
    assert.match(
      await readPublic(input, undefined, async () => {
        calls++;
      }),
      /Invalid/,
    );
    assert.deepEqual(edit([], { action: "add", name: input }).names, []);
  }
  assert.equal(calls, 0);
  assert.equal(repository("A-b/.dot_1"), "a-b/.dot_1");
  assert.match(
    edit([repo], { action: "add", name: repo.toUpperCase() }).message,
    /Already/,
  );
  const names = Array.from({ length: MAX_REPOS }, (_, i) => `a/item-${i}`);
  assert.match(edit(names, { action: "add", name: repo }).message, /Limit/);
});

test("one public GET, no credentials, projected results only and explicit truncation", async () => {
  const data = Array.from({ length: MAX_ITEMS + 1 }, (_, i) => issue(i + 1));
  data[0] = {
    ...issue(),
    title: "\u202eA\u0000\nB",
    draft: true,
    pull_request: { url: "untrusted" },
    body: "omitted",
    html_url: "untrusted",
    user: { login: "omitted" },
    comments: 42,
  };
  data[1].title = "😺".repeat(MAX_TITLE + 1);
  const calls = [];
  const result = await readPublic(repo, undefined, async (...args) => {
    calls.push(args);
    return Response.json(data);
  });
  assert.equal(calls.length, 1);
  const [[url, options]] = calls;
  assert.equal(
    url,
    `https://api.github.com/repos/sample/project/issues?state=open&sort=updated&direction=desc&per_page=${MAX_ITEMS + 1}`,
  );
  assert.equal(options.method, "GET");
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "manual");
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(Object.keys(options.headers), ["Accept", "User-Agent"]);
  assert.equal(result.items.length, MAX_ITEMS);
  assert.equal(result.more, true);
  assert.deepEqual(result.items[0], {
    number: 1,
    title: "A B",
    kind: "PR",
    draft: true,
    updated: Date.parse(issue().updated_at),
  });
  assert.equal(result.items[1].title, "😺".repeat(MAX_TITLE) + "…");
  assert.equal(result.items[1].kind, "Issue");
  assert.doesNotMatch(JSON.stringify(result), /omitted|untrusted|comments/);
  assert.equal((await read(Response.json(data.slice(0, -1)))).more, false);
});

test("refuse redirects, rate errors, bad schemas, bad JSON and oversized decoded responses", async () => {
  for (const [status, text] of [
    [301, /Redirect/],
    [307, /Redirect/],
    [404, /public/],
    [403, /rate limit/],
    [429, /rate limit/],
    [503, /Try again/],
  ]) {
    const message = await read(
      new Response("hidden", {
        status,
        headers: { location: "https://example.invalid/" },
      }),
    );
    assert.match(message, text);
    assert.doesNotMatch(message, /hidden|invalid/);
  }
  for (const row of [
    {},
    [issue(0)],
    [issue(), issue()],
    [issue(1.1)],
    [{ ...issue(), updated_at: "bad" }],
    [{ ...issue(), title: "\n" }],
    [{ ...issue(), state: "closed" }],
  ])
    assert.match(await read(Response.json(row)), /Unexpected/);
  const headers = { "content-type": "application/json" };
  assert.match(await read(new Response("[", { headers })), /Unexpected/);
  assert.match(
    await read(new Response(" ".repeat(MAX_BYTES) + "[]", { headers })),
    /exceeds/,
  );
  assert.match(
    await read(
      Response.json([], {
        headers: { "content-length": String(MAX_BYTES + 1) },
      }),
    ),
    /exceeds/,
  );
  assert.doesNotMatch(
    await readPublic(repo, undefined, async () => {
      throw Error("hidden");
    }),
    /hidden/,
  );
});

test("partial and non-owner grant lists fail closed", () => {
  const owner = { party: { kind: "person", person: "owner" }, owner: true };
  const agent = { party: { kind: "agent", session: "one" } };
  const check = (rows, moreAfter = false) =>
    ownerOnly({ rows, moreAfter }, "owner", "one");
  assert.ok(check([agent, owner]));
  assert.equal(check([owner], true), false);
  for (const rows of [
    [],
    [agent],
    [{ ...owner, owner: false }],
    [owner, { party: { kind: "person", person: "other" } }],
    [owner, { party: { kind: "agent", session: "other" } }],
    [owner, { party: { kind: "group" } }],
  ])
    assert.equal(check(rows), false);
});
