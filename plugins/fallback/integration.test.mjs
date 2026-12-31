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
    const attempt = () =>
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      });
    const failure = (errorMessage) =>
      fauxAssistantMessage([], { stopReason: "error", errorMessage });
    h.respond([
      attempt(),
      failure("Monthly usage limit reached"),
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
    async function selectModel(model) {
      const client = await server.client(admin, ctx);
      await client.root(async (root) => {
        const workspace = h.session;
        const list = await root.get(ThingsList, {
          workspace,
          kind: AgentKind.name,
          from: "",
        });
        const { rows } = await until(list.list, Boolean, root);
        const agent = await root.get(AgentKind.contract, {
          workspace,
          thing: rows[0].thing,
        });
        const conversation = await until(agent.main, Boolean, root);
        assert.equal(conversation, "1");
        await agent.setModel(
          { conversation, model: { provider, model, thinking: "off" } },
          root,
        );
      }, ctx);
      await wait(200);
    }
    const messages = () =>
      conv.commit(async (tx) => {
        const { items } = await tx.scanEntries(
          { conversationId: conv.id, order: "descending" },
          20,
        );
        return items.map((e) => e.model?.[0]);
      }, ctx);
    const guest = await person(server, { name: "Guest" }, ctx);
    await assert.rejects(call({ action: "get" }, guest));
    assert.equal((await check()).status, "switch");
    await selectModel("faux-thinking");
    const view = await check();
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
    const recovered = await messages();
    assert.equal(recovered[0].model, "faux-thinking");
    assert.equal(recovered[0].stopReason, "stop");
    assert.equal(recovered.filter((m) => m?.role === "user").length, 1);
    assert.equal(recovered.filter((m) => m?.role === "toolResult").length, 1);
    assert.equal(h.results().length, 1);
    assert.match(h.results()[0].text, /Saved/);
    h.respond([
      failure("usage_limit_reached"),
      attempt(),
      fauxAssistantMessage([fauxText("Unexpected")]),
    ]);
    await h.ask("Second synthetic request", ctx);
    await selectModel("faux-1");
    const retry = await check();
    assert.equal((await check(retry.revision)).status, "started");
    await wait(600);
    const [blocked] = await messages();
    assert.equal(blocked.role, "toolResult");
    assert.equal(blocked.isError, true);
    assert.match(
      JSON.stringify(blocked.content),
      /Answer-only recovery|not offered/,
    );
    h.respond([failure("invalid key")]);
    await h.ask("Other error", ctx);
    assert.equal((await check()).status, "unavailable");
    assert.equal((await call({ action: "get" })).status, "unavailable");
    await assert.rejects(call({ action: "resume", revision: resume }));
  },
);
