import { channel } from "node:diagnostics_channel";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { Availability, empty, Board } from "./contract.ts";
import { change } from "./core.ts";
const start = {
  action: "start",
  goal: "Review sample",
  steps: ["Read", "Check"],
  revision: 0,
};
test("one sequential cursor, stale updates rejected; paused and blocked plans keep their place", () => {
  let p = change(empty, start).plan;
  const apply = (action, extra = {}) => {
    p = change(p, { action, revision: p.revision, ...extra }).plan;
  };
  apply("advance", { note: "First step done" });
  apply("advance", { revision: 1 });
  assert.equal(p.done, 1);
  apply("pause");
  apply("advance");
  assert.equal(p.status, "paused");
  assert.equal(p.note, "First step done");
  apply("resume");
  apply("block");
  assert.equal(p.status, "active");
  apply("block", { note: "Missing file" });
  apply("advance");
  assert.equal(p.status, "blocked");
  assert.equal(p.done, 1);
  apply("resume");
  apply("advance");
  assert.equal(p.status, "completed");
  assert.equal(p.done, 2);
  const final = p;
  apply("advance");
  assert.deepEqual(p, final);
  apply("start", { goal: "Next", steps: ["New step"] });
  assert.equal(p.done, 0);
  apply("cancel");
  apply("resume");
  assert.equal(p.status, "cancelled");
});
test("reject invalid or overlapping plans without replacing the current task", () => {
  assert.deepEqual(change(empty, { ...start, steps: [" "] }).plan, empty);
  const p = change(empty, start).plan;
  assert.deepEqual(
    change(p, { ...start, revision: p.revision, goal: "Replacement" }).plan,
    p,
  );
  assert.deepEqual(
    change(p, { action: "advance", steps: ["Changed"], revision: p.revision })
      .plan,
    p,
  );
});
const path = fileURLToPath(new URL("./", import.meta.url));
test(
  "native session: create, read live, refuse competing changes, survive restart and isolate sessions",
  { timeout: 55000 },
  async (t) => {
    const server = await testServer(
      { plugins: [path, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h, other;
    t.after(async () => {
      try {
        await other?.close(ctx);
        await h?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    h = await testHarness(
      server,
      { plugins: [path], settings: "agent thing" },
      ctx,
    );
    const ask = async (input, agent = h) => {
      const code = `return await tools.forge__tasks__board__plan(${JSON.stringify(input)})`;
      agent.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("OK")]),
      ]);
      await agent.ask("Track the example", ctx);
      return agent.results().at(-1).text;
    };
    assert.match(await ask({ action: "get" }), /No session task/);
    assert.match(await ask(start), /Saved/);
    assert.match(await ask({ action: "advance", revision: 1 }), /Saved/);
    assert.match(
      await ask({ action: "advance", revision: 1 }),
      /Stale revision/,
    );
    await h.restart(ctx);
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const client = async (who, fn) =>
      (await server.client(who, ctx)).root(fn, ctx);
    const query = { offers: [] };
    channel("forge.tasks.attention.v1").publish(query);
    assert.equal(query.offers.length, 1);
    const attention = await server.host.root(
      (root) => query.offers[0](h.session, root),
      ctx,
      { principal: { kind: "person", person: admin.person, name: "Test" } },
    );
    assert.equal(attention.title, start.goal);
    assert.equal(attention.blocked, false);
    assert.equal(attention.note, undefined);
    const id = await client(admin, async (root) => {
      const rows = await root.get(ThingsList, {
        workspace: h.workspace,
        kind: Board.name,
        from: "",
      });
      const view = await rows.list.watch(root);
      const id = view.value.rows[0].thing;
      await view.stop();
      return id;
    });
    const page = (who, fn) =>
      client(who, async (root) =>
        fn(
          await root.get(Board.contract, { workspace: h.workspace, thing: id }),
          root,
        ),
      );
    await assert.rejects(
      page(guest, (ref) => withTicks(ref, "read").plan.value),
    );
    const write = async (input) =>
      page(admin, (ref, root) => withTicks(ref, "write").change(input, root));
    const results = await Promise.all([
      write({ action: "pause", revision: 2 }),
      write({ action: "pause", revision: 2 }),
    ]);
    assert.equal(results.filter((r) => r.message === "Saved").length, 1);
    assert.equal((await write({ action: "resume", revision: 3 })).plan.done, 1);
    assert.match(await ask({ action: "get" }), /Review sample/);
    other = await testHarness(
      server,
      { plugins: [path], settings: "agent thing" },
      ctx,
    );
    assert.match(await ask({ action: "get" }, other), /No session task/);
    assert.match(await ask({ action: "advance", revision: 4 }), /completed/);

    // The board page and the agent see one checkpoint. A person with write
    // can move cards, but even a worker holding write cannot use that method.
    const fresh = await write({ ...start, revision: 5, note: "Synthetic" });
    const card = { revision: fresh.plan.revision, index: 1, to: "doing" };
    const held = await h.held(
      id,
      (t) => t.granted.has("write"),
      within("board", ctx),
    );
    await assert.rejects(withTicks(held.ref, "write").move(card, ctx));
    const move = (input) =>
      page(admin, (ref, root) => withTicks(ref, "write").move(input, root));
    const toggle = (shown) =>
      client(admin, async (root) => {
        const workspace = h.workspace;
        const list = await root.get(ThingsList, {
          workspace,
          kind: Availability.name,
          from: "",
        });
        const { rows } = await until(
          list.list,
          (v) => v.rows.length === 1,
          within("marker", root),
        );
        const place = withTicks(
          await root.get(Workspace, { workspace }),
          "hide",
        );
        await place.hideThing({ thing: rows[0].thing, shown }, root);
      });
    await toggle(false);
    await assert.rejects(move(card));
    await toggle(true);
    const edits = await Promise.all([move(card), move(card)]);
    assert.equal(edits.filter((x) => x.message === "Saved").length, 1);
    assert.equal(edits.filter((x) => x.message.startsWith("Stale")).length, 1);
    const moved = edits[0].plan;
    assert.deepEqual(moved.steps, ["Check", "Read"]);
    assert.equal(moved.note, "Synthetic");
    await h.restart(ctx);
    assert.match(await ask({ action: "get" }), /Check[\s\S]*Read/);
    assert.match(
      await ask({ action: "advance", revision: card.revision }),
      /Stale revision/,
    );
    assert.match(
      await ask({ action: "advance", revision: moved.revision }),
      /Saved/,
    );
    const grant = (role) =>
      client(admin, async (root) => {
        const place = withTicks(
          await root.get(Workspace, { workspace: h.workspace }),
          "share",
        );
        await place.setRole(
          { party: { kind: "person", person: guest.person }, role },
          root,
        );
      });
    await grant("viewer");
    await page(guest, (ref) => {
      const plan = withTicks(ref, "read").plan.value;
      assert.deepEqual(plan.steps, moved.steps);
      assert.equal(plan.done, 1);
      assert.equal(withTicks(ref, "write"), undefined);
    });
    await grant("editor");
    const goals = { offers: [] };
    channel("forge.tasks.checklist.v1").publish(goals);
    const sample = () =>
      server.host.root((root) => goals.offers[0](h.session, root), ctx, {
        principal: admin,
      });
    const before = await sample();
    await page(guest, (ref, root) =>
      withTicks(ref, "write").move(
        {
          index: before.done,
          revision: before.revision,
          to: "done",
        },
        root,
      ),
    );
    const after = await sample();
    assert.equal(after.status, "completed");
    assert.deepEqual(after.steps, before.steps);
    assert.equal(after.revision, before.revision + 2);
    assert.equal(after.note, undefined);
  },
);
test("ambiguous boards are unavailable to attention, not a confirmed empty session", async (t) => {
  const { offerTasks } = await import("./attention.ts");
  const stop = offerTasks();
  t.after(stop);
  const query = { offers: [] };
  channel("forge.tasks.attention.v1").publish(query);
  const [read] = query.offers;
  const rows = [];
  const context = {
    principal: { kind: "person" },
    get: async () => ({
      list: { watch: async () => ({ value: { rows }, stop: async () => {} }) },
    }),
  };
  assert.equal(await read("session", context), null);
  rows.push({ thing: "a" }, { thing: "b" });
  await assert.rejects(read("session", context), /Unavailable/);
  const goals = { offers: [] };
  channel("forge.tasks.checklist.v1").publish(goals);
  assert.equal(await goals.offers[0]("session", context), null);
});
