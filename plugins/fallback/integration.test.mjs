import { SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { Review, Gate } from "./contract.ts";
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
const dir = fileURLToPath(new URL("./", import.meta.url)),
  tasks = fileURLToPath(new URL("../tasks/", import.meta.url));
test(
  "owner resumes the committed result once with the selected alternate",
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
    const admin = await owner(server, ctx);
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
      fauxAssistantMessage([], {
        stopReason: "error",
        errorMessage: "Monthly usage limit reached",
      }),
      fauxAssistantMessage([fauxText("OK")]),
    ]);
    assert.equal(
      (await h.ask("Synthetic checklist", ctx)).reason,
      "model_error",
    );
    assert.match(h.results().at(-1).text, /Saved/);
    const settings = await h.host.registry(SessionSettings, ctx),
      provider = settings.value.model.provider;
    const opened = await h.harness(ctx),
      conv = await opened.durable.conversation(1, ctx);
    const call = async (input, who = admin) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Review, { session: h.session })).change(input, root),
        ctx,
      );
    // The in-process scripted harness has a separate store from the server-routed worker.
    // Exercise its server-only gate locally; test owner and guest RPCs separately.
    const check = (expected) =>
      h.host.root(
        async (root) =>
          (await root.get(Gate, { session: h.session })).check(
            {
              owner: admin.person,
              main: "1",
              choice: settings.value.model,
              expected,
              expires: Date.now() + 5000,
            },
            root,
          ),
        ctx,
        { principal: { kind: "server" } },
      );
    const get = () => check();
    const guest = await person(server, { name: "Guest" }, ctx);
    await assert.rejects(call({ action: "get" }, guest));
    assert.equal((await get()).status, "switch");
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
        {
          conversation,
          model: { provider, model: "faux-thinking", thinking: "off" },
        },
        root,
      );
    }, ctx);
    await wait(200);
    const view = await get();
    assert.equal(view.status, "ready");
    const resume = view.revision;
    assert.equal((await check("stale")).status, "unavailable");
    const results = await Promise.allSettled([check(resume), check(resume)]);
    assert.equal(
      results.filter((r) => r.value?.status === "started").length,
      1,
    );
    await wait(600);
    assert.equal((await check(resume)).status, "unavailable");
    await conv.commit(async (tx) => {
      const ms = (
        await tx.scanEntries(
          { conversationId: conv.id, order: "descending" },
          20,
        )
      ).items.map((e) => e.model?.[0]);
      assert.equal(ms[0].model, "faux-thinking");
      assert.equal(ms[0].stopReason, "stop");
      assert.equal(ms.filter((m) => m?.role === "user").length, 1);
      assert.equal(ms.filter((m) => m?.role === "toolResult").length, 1);
    }, ctx);
    assert.equal(h.results().length, 1);
    assert.match(h.results()[0].text, /Saved/);
    const quota = fauxAssistantMessage([], {
      stopReason: "error",
      errorMessage: "usage_limit_reached",
    });
    const attempt = fauxAssistantMessage([fauxToolCall("codemode", { code })], {
      stopReason: "toolUse",
    });
    h.respond([quota, attempt, fauxAssistantMessage([fauxText("Unexpected")])]);
    await h.ask("Second synthetic request", ctx);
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
      await agent.setModel(
        {
          conversation: "1",
          model: { provider, model: "faux-1", thinking: "off" },
        },
        root,
      );
    }, ctx);
    await wait(200);
    assert.equal((await check((await get()).revision)).status, "started");
    await wait(600);
    await conv.commit(async (tx) => {
      const ms = (
        await tx.scanEntries(
          { conversationId: conv.id, order: "descending" },
          20,
        )
      ).items.map((e) => e.model?.[0]);
      assert.equal(ms[0].role, "toolResult");
      assert.equal(ms[0].isError, true);
      assert.match(
        JSON.stringify(ms[0].content),
        /Answer-only recovery|not offered/,
      );
    }, ctx);
    h.respond([
      fauxAssistantMessage([], {
        stopReason: "error",
        errorMessage: "invalid key",
      }),
    ]);
    await h.ask("Other error", ctx);
    assert.equal((await get()).status, "unavailable");
    assert.equal((await call({ action: "get" })).status, "unavailable");
    await assert.rejects(call({ action: "resume", revision: resume }));
  },
);
