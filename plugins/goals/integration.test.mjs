import { Availability } from "./plugin.ts";
import { channel } from "node:diagnostics_channel";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  Workspace,
  PI_WORKSPACE,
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
import { Store } from "./reviews.ts";
import { Review, Gate } from "./contract.ts";
const dir = fileURLToPath(new URL("./", import.meta.url)),
  tasks = fileURLToPath(new URL("../tasks/", import.meta.url));
test(
  "bounded continuation; only the private assessment survives isolated server restarts",
  { timeout: 120000 },
  async (t) => {
    let server = await testServer(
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
    const useModel = async (provider) =>
      (await server.client(admin, ctx)).root(async (root) => {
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
          {
            conversation,
            model: { provider, model: "faux-1", thinking: "off" },
          },
          root,
        );
      }, ctx);
    await useModel(provider);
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
      (s = await call({
        action,
        run: s.run,
        revision: s.revision,
        limits,
        notify,
      }));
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
    const toggle = async (shown) =>
      (await server.client(admin, ctx)).root(async (root) => {
        const workspace = h.session;
        const marker = await root.get(ThingsList, {
          workspace,
          kind: Availability.name,
          from: "",
        });
        const { rows } = await until(
          marker.list,
          (v) => v.rows.length > 0,
          root,
        );
        await withTicks(
          await root.get(Workspace, { workspace }),
          "hide",
        ).hideThing({ thing: rows[0].thing, shown }, root);
      }, ctx);
    await act("start");
    await toggle(false);
    await assert.rejects(get());
    await assert.rejects(attention());
    await toggle(true);
    s = await get();
    assert.equal(s.status, "Stopped");
    assert.equal(s.used, 0);
    const stale = s.revision;
    s = await call({
      action: "start",
      limits,
      revision: s.revision,
      objective: {
        criterion: "Discarded",
        due: new Date(Date.now() + 120000).toISOString(),
      },
    });
    assert.equal(s.review.outcome, "Pending");
    assert.equal(s.status, "Active");
    await act("pause");
    assert.equal(s.status, "Paused");
    assert.equal(
      (await call({ action: "start", limits, revision: stale })).status,
      "Paused",
    );
    await act("stop");
    assert.equal(s.status, "Stopped");
    assert.equal(s.review.outcome, "Unknown");
    h.respond([
      fauxAssistantMessage([fauxText("GOALS_CONTINUE")]),
      fauxAssistantMessage([fauxText("GOALS_CONTINUE")]),
    ]);
    await act("start", true);

    // A new ordinary approval deletes the previous assessment.
    assert.equal(s.review, undefined);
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
    const due = new Date(Date.now() + 180000).toISOString();
    const objective = { criterion: "Sample has two sections", due };
    const start = {
      action: "start",
      limits: { ...limits, minutes: 5 },
      objective,
      revision: s.revision,
    };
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
    assert.ok(s.seconds <= 180);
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
    const key = { session: h.session, person: admin.person };
    const record = () =>
      server.host.root(
        async (root) => (await root.get(Store, {})).read(key, root),
        ctx,
      );
    const saved = (await record()).review;
    assert.deepEqual(Object.keys(saved).sort(), [
      "goal",
      "match",
      "objective",
      "stamp",
      "status",
    ]);
    assert.deepEqual(saved.objective, objective);
    assert.equal(saved.status, "Unverified");
    await h.close(ctx);
    server = await server.restart(ctx);
    await assert.rejects(call(verify, guest));
    await assert.rejects(attention(guest));
    await assert.rejects(
      server.host.root(
        async (root) =>
          (await root.get(Review, { session: h.session })).change(
            { action: "get" },
            root,
          ),
        ctx,
        { principal: { kind: "worker", session: h.session } },
      ),
    );
    s = await get();
    assert.equal(s.status, "Off");
    assert.equal(s.run, "");
    assert.equal(s.review.outcome, "Unverified");
    assert.equal(s.review.canVerify, true);
    assert.equal(s.review.criterion, objective.criterion);
    assert.equal(s.review.due, due);
    assert.notEqual(s.revision, verify.revision);
    assert.equal((await call(verify)).review.outcome, "Unverified");
    assert.equal(
      (await call({ ...verify, run: s.run })).review.outcome,
      "Unverified",
    );
    const different = await testModelProvider(
      server,
      { workspace: h.workspace, by: admin },
      ctx,
    );
    await useModel(different);
    const changed = await get();
    assert.equal(changed.review.canVerify, false);
    assert.equal(
      (await call({ ...verify, revision: changed.revision, run: changed.run }))
        .review.outcome,
      "Unverified",
    );
    await useModel(provider);
    s = await get();
    assert.equal(s.review.canVerify, true);
    const confirm = { ...verify, revision: s.revision, run: s.run };
    const results = await Promise.all([call(confirm), call(confirm)]);
    assert.equal(
      results.filter((r) => r.reason.startsWith("State changed")).length,
      1,
    );
    s = await get();
    assert.equal(s.status, "Off");
    assert.equal(s.review.outcome, "Verified");
    assert.equal(s.review.canVerify, false);
    assert.deepEqual(s.review.evidence, evidence);
    assert.deepEqual(await attention(), {
      outcome: "Verified",
      due,
      overdue: false,
    });
    const checked = s.review;
    const clear = { action: "clear", run: s.run, revision: s.revision };
    server = await server.restart(ctx);
    s = await get();
    assert.deepEqual(s.review, checked);
    assert.notEqual(s.revision, clear.revision);
    assert.deepEqual((await call(clear)).review, checked);
    assert.deepEqual(
      (await call({ ...confirm, revision: s.revision })).review,
      checked,
    );
    assert.deepEqual(await attention(), {
      outcome: "Verified",
      due,
      overdue: false,
    });
    await assert.rejects(call({ ...clear, revision: s.revision }, guest));
    assert.equal(
      (await call({ ...clear, revision: s.revision })).review,
      undefined,
    );
    assert.equal(await attention(), null);
    assert.equal((await record()).review, undefined);
    assert.deepEqual(notices, ["Blocked"]);
  },
);

test(
  "interrupted approvals never replay; private session isolation, revocation and removal",
  { timeout: 90000 },
  async (t) => {
    let server = await testServer(
      { plugins: [dir, tasks, TEST_MODEL_PROVIDER] },
      ctx,
    );
    const harnesses = [];
    t.after(async () => {
      try {
        for (const h of harnesses) await h.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    const admin = await owner(server, ctx);
    const guest = await person(server, { name: "Guest" }, ctx);
    const call = async (h, input = { action: "get" }, who = admin) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Review, { session: h.session })).change(input, root),
        ctx,
      );
    const inspect = (h, person = admin.person) =>
      server.host.root(
        async (root) =>
          (await root.get(Store, {})).read(
            { session: h.session, person },
            root,
          ),
        ctx,
      );
    for (const item of ["A", "B"]) {
      const h = await testHarness(
        server,
        { plugins: [dir, tasks], settings: "agent thing" },
        ctx,
      );
      harnesses.push(h);
      const data = {
        action: "start",
        goal: `Sample ${item}`,
        steps: ["Check"],
        revision: 0,
      };
      h.respond([
        fauxAssistantMessage(
          [
            fauxToolCall("codemode", {
              code: `return await tools.forge__tasks__board__plan(${JSON.stringify(data)})`,
            }),
          ],
          { stopReason: "toolUse" },
        ),
        fauxAssistantMessage([fauxText("OK")]),
      ]);
      await h.ask("Synthetic checklist", ctx);
      assert.match(h.results().at(-1).text, /Saved/);
    }
    const [a, b] = harnesses;
    const limits = { turns: 2, minutes: 5, tokens: 10000 };
    const due = new Date(Date.now() + 300000).toISOString();
    const start = async (h, criterion) =>
      call(h, {
        action: "start",
        limits,
        objective: { criterion, due },
        revision: (await call(h)).revision,
      });
    const before = await start(a, "A only");
    const paused = await call(a, {
      action: "pause",
      revision: before.revision,
      run: before.run,
    });
    assert.equal(paused.status, "Paused");
    const staleResume = {
      action: "resume",
      revision: paused.revision,
      run: paused.run,
    };
    assert.equal(
      (await call(a, { ...staleResume, action: "clear" })).status,
      "Paused",
    );
    assert.equal((await call(b)).review, undefined);
    assert.equal((await inspect(a, guest.person)).review, undefined);
    const badStart = {
      action: "start",
      revision: (await call(b)).revision,
      limits,
    };
    const active = await start(b, "B only");
    assert.equal(active.status, "Active");
    for (const h of harnesses) await h.close(ctx);
    server = await server.restart(ctx);
    // Cross a dispatch tick with no owner interaction. Recovery cannot wake a worker.
    await wait(3400);
    const workers = await server.workers(ctx);
    for (const [h, criterion] of [
      [a, "A only"],
      [b, "B only"],
    ]) {
      assert.equal(workers[h.session], undefined);
      const s = await call(h);
      assert.equal(s.status, "Off");
      assert.equal(s.run, "");
      assert.equal(s.running, false);
      assert.equal(s.used, 0);
      assert.equal(s.notify, false);
      assert.equal(s.seconds, 0);
      assert.equal(s.ready, true);
      assert.equal(s.review.outcome, "Unknown");
      assert.equal(s.review.canVerify, false);
      assert.equal(s.review.due, due);
      assert.equal(s.review.criterion, criterion);
      for (const action of ["resume", "verify"]) {
        const denied = await call(h, {
          action,
          run: s.run,
          revision: s.revision,
          evidence: { source: "Test", finding: "Sample" },
        });
        assert.equal(denied.status, "Off");
        assert.equal(denied.review.outcome, "Unknown");
      }
    }
    assert.equal((await call(a, staleResume)).status, "Off");
    assert.equal((await call(b, badStart)).status, "Off");
    // Even the owner loses access while this session is shared.
    await (
      await server.client(admin, ctx)
    ).root(
      async (root) =>
        withTicks(
          await root.get(Workspace, { workspace: a.workspace }),
          "share",
        ).setRole(
          { party: { kind: "person", person: guest.person }, role: "viewer" },
          root,
        ),
      ctx,
    );
    await assert.rejects(call(a));
    await assert.rejects(call(a, undefined, guest));
    assert.equal((await call(b)).review.criterion, "B only");
    const offers = [];
    channel("forge.goals.attention.v1").publish({ offers });
    await assert.rejects(
      server.host.root((root) => offers[0](a.session, root), ctx, {
        principal: admin,
      }),
    );
    await (
      await server.client(admin, ctx)
    ).root(
      async (root) =>
        withTicks(
          await root.get(Workspace, { workspace: PI_WORKSPACE }),
          "move",
        ).removeWorkspace({ workspace: a.workspace }, root),
      ctx,
    );
    for (let n = 0; n < 60 && (await inspect(a)).review; n++) await wait(100);
    assert.equal((await inspect(a)).review, undefined);
    assert.equal((await inspect(b)).review.status, "Unknown");
  },
);

test(
  "native expiry boundaries and stale writes cannot resurrect removed reviews",
  { timeout: 45000 },
  async (t) => {
    const server = await testServer({ plugins: [dir] }, ctx);
    t.after(() => server.close(ctx));
    const { person } = await owner(server, ctx);
    const first = { person, session: crypto.randomUUID() };
    const second = { person, session: crypto.randomUUID() };
    const third = { person, session: crypto.randomUUID() };
    const change = (key, expected, next) =>
      server.host.root(
        async (root) =>
          (await root.get(Store, {})).swap({ ...key, expected, next }, root),
        ctx,
      );
    const record = (key) =>
      server.host.root(
        async (root) => (await root.get(Store, {})).read(key, root),
        ctx,
      );
    const sample = (delay) => ({
      stamp: crypto.randomUUID(),
      status: "Unknown",
      goal: "Example",
      match: "",
      objective: {
        criterion: "Check output",
        due: new Date(Date.now() - 3600000 + delay).toISOString(),
      },
    });
    assert.equal(await change(first, "", sample(-10)), false);
    const soon = sample(1500);
    const live = sample(90000);
    for (const key of [first, second, third])
      assert.equal(await change(key, "", soon), true);
    await wait(1600);
    assert.equal((await record(first)).review, undefined);
    assert.equal(await change(second, soon.stamp, live), false);
    await server.host.root(
      async (root) => (await root.get(Store, {})).sweep({}, root),
      ctx,
    );
    // A put with no predecessor succeeds only after physical deletion.
    assert.equal(await change(third, "", live), true);
    assert.equal(await change(third, soon.stamp), false);
    assert.deepEqual((await record(third)).review, live);
    await server.host.root(
      async (root) =>
        (await root.get(Store, {})).forgetPerson({ person }, root),
      ctx,
    );
    assert.equal((await record(third)).review, undefined);
    assert.equal(await change(third, live.stamp, sample(90000)), false);
  },
);
