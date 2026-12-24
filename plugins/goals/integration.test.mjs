import { channel } from "node:diagnostics_channel";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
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
import { Review, Gate } from "./contract.ts";
const dir = fileURLToPath(new URL("./", import.meta.url)),
  tasks = fileURLToPath(new URL("../tasks/", import.meta.url));
test(
  "real session, local Tasks, private direct approval, bounded continuation and stop",
  { timeout: 58000 },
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
  },
);
