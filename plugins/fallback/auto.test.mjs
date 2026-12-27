import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  BACKGROUND_CONTEXT as ctx,
  until,
  ThingsList,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import {
  testServer,
  TEST_MODEL_PROVIDER,
  owner,
  ids,
  callAnswer,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import {
  Things,
  makeWorkspace,
  makeThing,
} from "@earendil-works/pi-roam/v1/server";
import {
  SessionWorkspace,
  AgentConversation,
  AgentKind,
  SessionControl,
} from "@earendil-works/pi-roam/v1/sessions";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { Access, Setup } from "./route.ts";
import { Availability } from "./plugin.ts";
import { routed } from "./routing.ts";
const dir = fileURLToPath(new URL("./", import.meta.url));
test(
  "native router: simulated cross-provider quota after one tool",
  { timeout: 40000 },
  async (t) => {
    // Derive a test-only provider from the installed testing fixture, in a
    // temporary directory. Neither the core nor the original fixture is edited.
    const fixture = await mkdtemp(join(dir, "..", "..", "test-faux-"));
    t.after(() => rm(fixture, { recursive: true, force: true }));
    await cp(TEST_MODEL_PROVIDER, fixture, { recursive: true });
    const worker = join(fixture, "worker.ts");
    const src = await readFile(worker, "utf8");
    assert.match(src, /function answerOf/);
    await writeFile(
      worker,
      src
        .replace(
          "const answered =",
          'if(context.messages[0]?.role==="system" && String(context.messages[0].content).startsWith("You are a context summarization")){faux.setResponses([fauxAssistantMessage("fixture summary")]);return faux.provider.streamSimple(model,context,options);} const answered =',
        )
        .replace(
          "function answerOf(answer: string) {",
          `function answerOf(answer: string) {if(answer==='LIMIT')return fauxAssistantMessage([],{stopReason:'error',errorMessage:'usage_limit_reached'});`,
        ),
    );
    for (const f of ["plugin.json", "contract.ts"]) {
      const file = join(fixture, f);
      await writeFile(
        file,
        (await readFile(file, "utf8")).replaceAll(
          "pi.test-model-provider",
          "fixture.test-model-provider",
        ),
      );
    }
    const mf = join(fixture, "plugin.json");
    await writeFile(
      mf,
      JSON.stringify({
        ...JSON.parse(await readFile(mf, "utf8")),
        version: "0.1.0",
      }),
    );
    const { FauxModelProvider } = await import(join(fixture, "contract.ts"));
    const testModelProvider = (server, { name, script, by, workspace }, ctx) =>
      server.host.root(
        async (root) =>
          (
            await makeThing(
              await root.get(Things, {}),
              FauxModelProvider,
              {
                workspace,
                by: { kind: "person", person: by.person },
                name,
                input: { script },
              },
              root,
            )
          ).thing,
        ctx,
      );
    const server = await testServer({ plugins: [dir, fixture] }, ctx);
    t.after(() => server.close(ctx));
    const admin = await owner(server, ctx);
    const workspace = await server.host.root(
      async (root) => (await root.get(Things, {})).pi({}, root),
      ctx,
    );
    const primary = await testModelProvider(
      server,
      {
        workspace,
        by: admin,
        name: "First",
        script: [
          callAnswer("codemode", { code: "return 41" }),
          "LIMIT",
          "Wrong primary",
          "Primary again",
          "LIMIT",
          "LIMIT",
        ],
      },
      ctx,
    );
    const backup = await testModelProvider(
      server,
      {
        workspace,
        by: admin,
        name: "Second",
        script: [
          "Missing steps",
          callAnswer("codemode", { code: "return 42" }),
          "Recovered",
        ],
      },
      ctx,
    );
    const { workspace: session } = await server.host.root(
      async (root) =>
        makeWorkspace(
          await root.get(Things, {}),
          SessionWorkspace,
          {
            workspace,
            name: "Synthetic",
            input: {
              model: {
                provider: primary,
                model: ids.model("faux-1"),
                thinking: "off",
              },
            },
            by: { kind: "person", person: admin.person },
          },
          root,
        ),
      ctx,
    );
    const client = await server.client(admin, ctx);
    const change = (input) =>
      client.root(
        async (root) =>
          (await root.get(Setup, { session })).change(input, root),
        ctx,
      );
    const view = await change({ op: "get" });
    assert.equal(view.choices.length, 3);
    await assert.rejects(
      change({
        op: "prepare",
        expected: view.revision,
        reserve: { provider: primary, model: "faux-1" },
      }),
    );
    const saved = await change({
      op: "prepare",
      expected: view.revision,
      reserve: { provider: backup, model: "faux-1" },
    });
    assert.equal(saved.enabled, false);
    const router = await server.host.root(async (root) => {
      const c = await root.get(SessionModels, {
        workspace: session,
        agents: "own",
      });
      await until(c.complete, (v) => v === true, root);
      for (let i = 0; i < 30; i++) {
        const f = (await c.list({}, root)).find((row) =>
          row.models.some((m) => m.model === "forge-auto"),
        );
        if (f) return f.provider;
        await delay(100);
      }
      throw Error("Not listed");
    }, ctx);
    await client.root(async (root) => {
      const list = await root.get(ThingsList, {
        workspace: session,
        kind: AgentKind.name,
        from: "",
      });
      const { rows } = await until(list.list, (v) => !!v, root);
      const agent = await root.get(AgentKind.contract, {
        workspace: session,
        thing: rows[0].thing,
      });
      await agent.setCompaction(
        { conversation: "1", compaction: { keepRecentTokens: 1 } },
        root,
      );
      await agent.setModel(
        {
          conversation: "1",
          model: { provider: router, model: "forge-auto", thinking: "off" },
        },
        root,
      );
    }, ctx);
    await delay(400);
    const ready = await change({ op: "get" });
    assert.equal(ready.selected, true);
    const enabled = await change({ op: "enable", expected: ready.revision });
    assert.ok(enabled.enabled);
    const send = (
      requestId,
      author = { kind: "person", person: admin.person, name: "Test" },
    ) =>
      server.host.root(async (root) => {
        const control = await root.get(SessionControl, { session });
        await control.send(
          { conversation: "1", text: "Test", author, requestId },
          root,
        );
        for (let i = 0; i < 60; i++) {
          await delay(150);
          const result = await control.answer(
            { conversation: "1", entries: 30 },
            root,
          );
          if (result.state === "idle") return result.answers.map((x) => x.text);
        }
        throw Error("No answer");
      }, ctx);
    const telegram = {
      kind: "plugin",
      plugin: "forge.telegram",
      name: "Telegram 123456/1 @" + admin.person + ":42",
    };
    assert.deepEqual(await send("telegram:123456:1", telegram), ["Recovered"]);
    const before = ["Recovered", "Primary again"];
    assert.deepEqual(await send("second"), before);
    assert.deepEqual(
      await send("scheduled", {
        kind: "plugin",
        plugin: "forge.telegram",
        name: "Scheduled task fixture",
      }),
      before,
    );
    // A stale ticket must not even resolve the primary when the owner hides
    // access. An ordinary pause, in contrast, still uses the primary.
    const policy = () =>
      server.host.root(
        async (root) =>
          (await root.get(Access, {})).resolve({ provider: router }, root),
        ctx,
        { principal: { kind: "worker", session } },
      );
    assert.equal((await policy()).enabled, true);
    const show = (shown) =>
      client.root(async (root) => {
        const list = await root.get(ThingsList, {
          workspace: session,
          kind: Availability.name,
          from: "",
        });
        const { rows } = await until(list.list, (v) => v.rows.length > 0, root);
        await (
          await root.get(Workspace, { workspace: session })
        ).hideThing({ thing: rows[0].thing, shown }, root);
      }, ctx);
    await show(false);
    await assert.rejects(policy());
    await assert.rejects(change({ op: "get" }));
    let attempts = 0;
    const blocked = await routed(
      {
        policy,
        usingReserve: () => false,
        models: {
          getModel() {
            attempts++;
          },
        },
      },
      { messages: [] },
      { signal: new AbortController().signal },
    ).result();
    assert.equal(blocked.stopReason, "error");
    assert.equal(attempts, 0);
    await show(true);
    assert.equal((await policy()).enabled, true);
    const paused = await change({ op: "disable", expected: enabled.revision });
    assert.equal(paused.enabled, false);
    await assert.rejects(change({ op: "enable", expected: enabled.revision }));
    assert.deepEqual(await send("last"), before);
    await client.root(async (root) => {
      const conversation = await root.get(AgentConversation, {
        session,
        conversation: "1",
      });
      const read = async () =>
        (await conversation.entries({ limit: 60 }, root)).items;
      const results = (await read()).filter((e) => e.kind === "pi.tool-result");
      assert.equal(results.length, 2);
      assert.ok(results.every((e) => !e.model[0].isError));
      await conversation.compact({}, root);
      for (let i = 0; i < 25; i++) {
        await delay(100);
        if ((await read()).some((e) => e.kind === "pi.compaction")) return;
      }
      throw Error("Compaction failed");
    }, ctx);
    const guest = await person(server, { name: "Guest" }, ctx);
    await assert.rejects(
      (await server.client(guest, ctx)).root(
        async (root) =>
          (await root.get(Setup, { session })).change({ op: "get" }, root),
        ctx,
      ),
    );
  },
);
