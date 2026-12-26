import { channel } from "node:diagnostics_channel";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  withTicks,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testModelProvider,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { Board } from "../tasks/contract.ts";
import { Review, Gate } from "./contract.ts";
const dir = fileURLToPath(new URL("./", import.meta.url)),
  tasks = fileURLToPath(new URL("../tasks/", import.meta.url));
test(
  "real session, local Tasks, private direct approval, bounded continuation and stop",
  { timeout: 85000 },
  async (t) => {
    const server = await testServer(
      { plugins: [dir, tasks, TEST_MODEL_PROVIDER] },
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
      { plugins: [dir, tasks], settings: "agent thing" },
      ctx,
    );
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const call = async (input, who = admin) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Review, { session: h.session })).change(input, root),
        ctx,
      );
    const get = () => call({ action: "get" });
    await assert.rejects(call({ action: "get" }, guest));
    await assert.rejects(
      (await server.client(admin, ctx)).root(
        async (root) =>
          (await root.get(Gate, { session: h.session })).check(
            { main: "1" },
            root,
          ),
        ctx,
      ),
    );
    assert.equal((await get()).ready, false);
    const data = {
      action: "start",
      goal: "Review example",
      steps: ["Read", "Check"],
      revision: 0,
    };
    const code = `return await tools.forge__tasks__board__plan(${JSON.stringify(data)})`;
    h.respond([
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage([fauxText("OK")]),
    ]);
    await h.ask("Synthetic checklist", ctx);
    assert.match(h.results().at(-1).text, /Saved/);
    const provider = await testModelProvider(
      server,
      { workspace: h.workspace, by: admin, script: ["GOALS_CONTINUE"] },
      ctx,
    );
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      const list = await root.get(ThingsList, {
        workspace: h.session,
        kind: AgentKind.name,
        from: "",
      });
      const { rows } = await until(list.list, (v) => !!v, root);
      const agent = await root.get(AgentKind.contract, {
        workspace: h.session,
        thing: rows[0].thing,
      });
      const conversation = await until(agent.main, (v) => !!v, root);
      await agent.setModel(
        { conversation, model: { provider, model: "faux-1", thinking: "off" } },
        root,
      );
    }, ctx);
    const notices = [];
    const bus = channel("forge.goals.telegram.v1");
    const offer = (q) =>
      q.offers.push({
        target: "fixture",
        send: async (main, status, current) => {
          if (current()) notices.push(status);
        },
      });
    bus.subscribe(offer);
    t.after(() => bus.unsubscribe(offer));
    let s = await get();
    assert.equal(s.ready, true);
    assert.equal(s.goal, data.goal);
    const limits = { turns: 3, tokens: 60000, minutes: 1 };
    const act = async (action, notify = false) =>
      (s = await call({ action, revision: s.revision, limits, notify }));
    const attention = async (who = admin) => {
      const offers = [];
      channel("forge.goals.attention.v1").publish({ offers });
      assert.equal(offers.length, 1);
      return server.host.root((root) => offers[0](h.session, root), ctx, {
        principal: { kind: "person", person: who.person, name: "Test" },
      });
    };
    await assert.rejects(attention(guest));
    assert.equal(await attention(), null);
    const stale = s.revision;
    await act("start");
    assert.equal(s.status, "Active");
    await act("pause");
    assert.equal(s.status, "Paused");
    assert.equal(
      (await call({ action: "start", limits, revision: stale })).status,
      "Paused",
    );
    await act("stop");
    assert.equal(s.status, "Stopped");
    h.respond([
      fauxAssistantMessage([fauxText("GOALS_CONTINUE")]),
      fauxAssistantMessage([fauxText("GOALS_CONTINUE")]),
    ]);
    await act("start", true);

    assert.equal(s.notify, true);
    for (let n = 0; n < 47 && s.status === "Active"; n++) {
      await wait(500);
      s = await get();
    }
    assert.ok(s.spent > 0);
    assert.equal(s.used, 2);
    assert.equal(s.status, "Blocked");
    assert.deepEqual(notices, ["Blocked"]);
    assert.equal(s.strikes, 2);
    assert.equal(await attention(), null);
    assert.equal(s.done, 0);
    const previous = s.run;
    await act("start");
    assert.equal(s.notify, false);
    assert.notEqual(previous, s.run);
    assert.equal(
      (await call({ action: "stop", run: previous, revision: stale })).status,
      "Active",
    );
    assert.equal(
      (await call({ action: "stop", run: s.run, revision: stale })).status,
      "Stopped",
    );
    s = await get();
    const due = new Date(Date.now() + 55000).toISOString();
    const objective = { criterion: "Sample has two sections", due };
    const start = { action: "start", limits, objective, revision: s.revision };
    assert.equal((await call({ ...start, notify: true })).status, "Stopped");
    assert.equal(
      (await call({ ...start, objective: { ...objective, criterion: " " } }))
        .status,
      "Stopped",
    );
    // The scripted provider returns text only. Simulate a reported step via
    // the real Tasks write contract while each turn awaits settlement.
    const advance = async (revision) =>
      (await server.client(admin, ctx)).root(async (root) => {
        const list = await root.get(ThingsList, {
          workspace: h.session,
          kind: Board.name,
          from: "",
        });
        const { rows } = await until(list.list, (v) => !!v, root);
        const board = await root.get(Board.contract, {
          workspace: h.session,
          thing: rows[0].thing,
        });
        return withTicks(board, "write").change(
          { action: "advance", revision },
          root,
        );
      }, ctx);
    s = await call(start);
    assert.equal(s.status, "Active");
    assert.ok(s.seconds <= 55);
    assert.deepEqual(await attention(), {
      outcome: "Pending",
      due,
      overdue: false,
    });
    let written = 0;
    for (let n = 0; n < 100 && s.status === "Active"; n++) {
      await wait(250);
      s = await get();
      if (s.running && s.used > written)
        assert.equal((await advance(++written)).message, "Saved");
    }
    assert.equal(s.status, "Unverified", s.reason);
    assert.equal(s.review.canVerify, true);
    assert.equal(s.used, 2);
    const evidence = {
      source: "Sample output",
      finding: "Two sections visible",
    };
    const verify = {
      action: "verify",
      run: s.run,
      revision: s.revision,
      evidence,
    };
    await assert.rejects(call(verify, guest));
    for (const invalid of [
      { run: previous },
      { revision: stale },
      { evidence: { ...evidence, source: " " } },
    ]) {
      assert.equal(
        (await call({ ...verify, ...invalid })).status,
        "Unverified",
      );
    }
    const results = await Promise.all([call(verify), call(verify)]);
    assert.equal(
      results.filter((r) => r.reason.startsWith("State changed")).length,
      1,
    );
    s = await get();
    assert.equal(s.status, "Verified");
    assert.equal(s.review.canVerify, false);
    assert.deepEqual(s.review.evidence, evidence);
    assert.deepEqual(await attention(), {
      outcome: "Verified",
      due,
      overdue: false,
    });
    assert.deepEqual(notices, ["Blocked"]);
  },
);
