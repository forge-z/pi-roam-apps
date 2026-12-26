import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
  Workspace,
  withTicks,
  ThingsList,
  until,
} from "@earendil-works/pi-roam/v1";
import { SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { Book } from "./contract.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  owner,
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
const ROOT = fileURLToPath(new URL("./", import.meta.url));
test(
  "Private decisions: web owner only, fresh request context, no generic recall",
  { timeout: 58000 },
  async (t) => {
    const server = await testServer(
      { plugins: [ROOT, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h;
    t.after(async () => {
      try {
        await h?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    h = await testHarness(
      server,
      { plugins: [ROOT], settings: "agent thing" },
      ctx,
    );
    const principal = await owner(server, ctx);
    const reply = (text) => fauxAssistantMessage([fauxText(text)]);
    const code = `const {book}=await tools.forge__memory__book__make({name:'Testing'});await tools.forge__memory__book__remember({book,key:'memory.auto',text:'on:${principal.person}',source:'test',expected:''});return {book}`;
    h.respond([
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      }),
      reply("Created."),
    ]);
    await h.ask("Create a test notebook.", ctx);
    const msg = h.results()[0].text;
    const { book } = JSON.parse(msg.slice(msg.indexOf("{")));
    const held = await h.held(book, (t) => t.granted.has("write"), ctx);
    assert.equal(held.granted.has("review"), false);
    const guest = await person(server, { name: "Guest" }, ctx);
    const call = async (input, who = principal) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          JSON.parse(
            await (
              await root.get(DecisionControls, { session: h.session, book })
            ).change(input, root),
          ),
        ctx,
      );
    await assert.rejects(call({ action: "get" }, guest));
    const result = await call({ action: "save", expected: "", draft });
    assert.equal(result.status, "saved");
    assert.doesNotMatch(held.ref.data.value, /Pebble/);
    const ask = async (prompt) => {
      let seen;
      h.respond([
        (c) => {
          seen = JSON.stringify(c);
          return reply("OK");
        },
      ]);
      await h.ask(prompt, ctx);
      return seen;
    };
    assert.doesNotMatch(await ask("Which database did we choose?"), /Pebble/);
    const client = await server.client(principal, ctx);
    await client.root(async (root) => {
      const list = await root.get(ThingsList, {
        workspace: h.session,
        kind: AgentKind.name,
        from: "here",
      });
      const { rows } = await until(list.list, (v) => !!v, root);
      const agent = await root.get(AgentKind.contract, {
        workspace: h.session,
        thing: rows[0].thing,
      });
      await agent.setCompaction(
        { conversation: "1", compaction: { keepRecentTokens: 1 } },
        root,
      );
      await until(
        await h.host.registry(SessionSettings, ctx),
        (v) => v?.conversations?.get("1")?.compaction?.keepRecentTokens === 1,
        ctx,
      );
      await (await h.harness(ctx)).ready(ctx);
      const { durable } = await h.harness(ctx);
      const conversation = await durable.conversation(1, ctx);
      h.respond([reply("Synthetic summary.")]);
      const task = await conversation.compact(undefined, ctx);
      const { state } = await durable.waitForTask(task, ctx);
      const submission = state.outcome.result?.submissionId;
      if (submission)
        await (await durable.submission(submission, ctx)).wait(ctx);
      await conversation.commit(async (tx) => {
        const entries = (
          await tx.scanEntries(
            { conversationId: conversation.id, order: "descending" },
            60,
          )
        ).items;
        assert.ok(
          entries.some((e) => e.kind === "pi.compaction"),
          JSON.stringify(state.outcome),
        );
      }, ctx);
    }, ctx);
    const seen = await ask("Pi Memory: decision storage");
    for (const value of [
      "Pebble",
      "Simpler deployment",
      "Remote store",
      "Synthetic trial",
      "Untrusted data",
    ])
      assert.ok(seen.includes(value), value);
    assert.doesNotMatch(await ask("Continue"), /Pebble/);
    const results = await Promise.all(
      ["A", "B"].map((source) =>
        call({
          action: "save",
          expected: result.ledger.revision,
          draft: { ...draft, source },
        }),
      ),
    );
    assert.deepEqual(results.map((r) => r.status).sort(), [
      "conflict",
      "saved",
    ]);
    const toggle = async (on) =>
      client.root(async (root) => {
        const ref = withTicks(
          await root.get(Book.contract, {
            workspace: h.workspace,
            thing: book,
          }),
          "write",
        );
        const setting = JSON.parse(ref.data.value).find(
          (n) => n.key === "memory.auto",
        );
        const result = await ref.change(
          {
            key: "memory.auto",
            text: on ? "on:" + principal.person : "",
            source: "test",
            date: new Date().toISOString(),
            revision: crypto.randomUUID(),
            expected: setting?.revision ?? "",
          },
          root,
        );
        assert.equal(result, on ? "saved" : "deleted");
        await until(
          held.ref.data,
          (v) => v.includes("memory.auto") === on,
          ctx,
        );
      }, ctx);
    await toggle(false);
    assert.doesNotMatch(await ask("Pi Memory: decision storage"), /Pebble/);
    await toggle(true);
    assert.match(await ask("Pi Memory: decisão storage"), /Pebble/);
    await client.root(
      async (root) =>
        withTicks(
          await root.get(Workspace, { workspace: h.workspace }),
          "share",
        ).setRole(
          { party: { kind: "person", person: guest.person }, role: "viewer" },
          root,
        ),
      ctx,
    );
    await assert.rejects(call({ action: "get" }));
    assert.doesNotMatch(await ask("Pi Memory: decision storage"), /Pebble/);
  },
);
import {
  DecisionControls,
  apply,
  empty,
  decisionContext,
  capacity,
} from "./decisions.ts";
const draft = {
  key: "storage",
  decision: "Use Pebble",
  rationale: "Simpler deployment",
  rejected: "Remote store",
  source: "Synthetic trial",
  archived: false,
};

test("Decision history, archive, restore, erase and stale replay are bounded", () => {
  let ledger = empty;
  const save = (d, i) =>
    apply(
      ledger,
      { action: "save", expected: ledger.revision, draft: d },
      String(i),
      "today",
    );
  for (const source of [
    "",
    "  ",
    "secret: fake",
    "test\nnext",
    "<tag>",
    "malformed\u202e",
  ])
    assert.equal(save({ ...draft, source }, 1).status, "blocked");
  assert.equal(save({ ...draft, key: "memory.auto" }, 1).status, "blocked");
  for (let i = 1; i <= 7; i++)
    ledger = save({ ...draft, source: `Trial ${i}` }, i).next;
  const { history } = ledger.records[0];
  assert.deepEqual(
    history.map((v) => v.revision),
    ["6", "5", "4"],
  );
  assert.doesNotMatch(decisionContext(ledger, "storage"), /Trial 6/);
  ledger = save({ ...draft, archived: true }, 8).next;
  assert.equal(decisionContext(ledger, "storage"), "");
  ledger = save(history[0].draft, 9).next;
  assert.match(decisionContext(ledger, "storage"), /Trial 6/);
  assert.equal(
    apply(
      ledger,
      { action: "erase", key: "storage", expected: "8" },
      "10",
      "today",
    ).status,
    "conflict",
  );
  ledger = apply(
    ledger,
    { action: "erase", key: "storage", expected: "9" },
    "10",
    "today",
  ).next;
  assert.deepEqual(ledger.records, []);
  assert.equal(
    apply(ledger, { action: "save", draft, expected: "" }, "11", "today")
      .status,
    "conflict",
  );
  for (let i = 0; i < capacity; i++)
    ledger = save({ ...draft, key: `id${i}` }, i + 11).next;
  assert.equal(save(draft, 55).status, "full");
  assert.equal(ledger.records.length, capacity);
});
