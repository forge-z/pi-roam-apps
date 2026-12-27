import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Availability as BridgeAccess } from "./plugin.ts";
import {
  ThingsList,
  BACKGROUND_CONTEXT as ctx,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  within,
  testServer,
  testModelProvider,
  ids,
  TEST_MODEL_PROVIDER,
  owner,
} from "@earendil-works/pi-roam/v1/testing";
import { Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import {
  SessionWorkspace,
  SessionPresence,
} from "@earendil-works/pi-roam/v1/sessions";
import { adapter } from "./pi.ts";
import { step } from "./bridge.ts";
import { transport } from "./transport.ts";
const ROOT = fileURLToPath(new URL("./", import.meta.url));
test(
  "Pi Roam session: Telegram text → agent → matching final answer",
  { timeout: 45000 },
  async (t) => {
    const server = await testServer(
      { plugins: [ROOT, TEST_MODEL_PROVIDER] },
      ctx,
    );
    t.after(() => server.close(ctx));
    const principal = await owner(server, ctx);
    const workspace = await server.host.root(
      async (root) => (await root.get(Things, {})).pi({}, root),
      ctx,
    );
    const provider = await testModelProvider(
      server,
      {
        workspace,
        by: principal,
        script: ["Hello from Pi", "Stay in Roam", "Synthetic summary"],
      },
      ctx,
    );
    const h = await server.host.root(
      async (root) =>
        makeWorkspace(
          await root.get(Things, {}),
          SessionWorkspace,
          {
            workspace,
            name: "Test",
            input: {
              model: { provider, model: ids.model("faux-1"), thinking: "off" },
            },
            by: { kind: "person", person: principal.person },
          },
          root,
        ),
      ctx,
    );
    const c = {
      session: h.workspace,
      person: principal.person,
      user: "42",
      token: "123456:synthetic",
    };
    // A real listener retries while Pi is seeding; this fixture calls the adapter directly.
    await server.host.root(async (root) => {
      const list = await root.get(ThingsList, {
        workspace: c.session,
        kind: BridgeAccess.name,
        from: "",
      });
      await until(
        list.list,
        (v) => v.rows.some((r) => r.available && r.letIn),
        within("Telegram seed", root),
      );
    }, ctx);
    const pi = adapter(server.host, c, ctx);
    const catalog = await pi.models();
    assert.equal(catalog.current.model, "faux-1");
    assert.deepEqual(catalog.levels, ["off"]);
    const choice = {
      expected: catalog.version,
      provider,
      model: "faux-thinking",
    };
    const changed = await pi.models(choice);
    assert.equal(changed.current.model, "faux-thinking");
    assert.ok(changed.levels.includes("high"));
    assert.match(await pi.models(choice), /changed/);
    assert.match(
      await pi.models({ ...choice, expected: changed.version, effort: "max" }),
      /Unsupported/,
    );
    const adjusted = await pi.models({
      ...choice,
      expected: changed.version,
      effort: "high",
    });
    assert.equal((await pi.models()).current.thinking, "high");
    const restored = await pi.models({
      provider,
      model: "faux-1",
      expected: adjusted.version,
    });
    assert.equal(restored.current.thinking, "off");
    const sent = [];
    let number = 11;
    const http = async (url, opts) => {
      const method = url.split("/").at(-1);
      const body = JSON.parse(opts.body);
      let result;
      if (method === "getUpdates")
        result = [
          {
            update_id: number,
            message: {
              chat: { id: 42, type: "private" },
              from: { id: 42, is_bot: false },
              date: 100,
              text: "Hello from Telegram",
            },
          },
        ];
      else if (method === "sendMessage") {
        sent.push(body);
        result = { message_id: 200 };
      } else throw Error("unexpected API method");
      return Response.json({ ok: true, result });
    };
    const api = transport(c, new AbortController().signal, http);
    let state = { since: 1, offset: 0 };
    const pending = await step(
      c,
      state,
      async (next) => {
        state = next;
      },
      api,
      pi,
    );
    for (let i = 0; i < 50; i++) {
      if (await pending.poll()) break;
      await delay(100);
    }
    assert.equal(state.offset, 12);
    assert.equal(
      await pi.progress({
        conversation: await pi.main(),
        tag: "Telegram 123456/11",
      }),
      undefined,
    );
    assert.equal(sent.length, 1);
    assert.equal(sent[0].text, "Hello from Pi");
    assert.equal(sent[0].chat_id, "42");
    assert.equal(sent[0].disable_notification, false);
    // Keep a real presence reference as the paired person during the second turn.
    await server.host.root(
      async (root) => {
        const presence = await root.get(SessionPresence, {
          session: h.workspace,
        });
        await until(presence.count, (n) => n === 1, root);
        number = 12;
        const next = await step(
          c,
          state,
          async (value) => {
            state = value;
          },
          api,
          pi,
        );
        for (let i = 0; i < 50; i++) {
          if (await next.poll()) break;
          await delay(100);
        }
        assert.equal(state.offset, 13);
        assert.equal(sent.length, 2);
        assert.equal(sent[1].text, "Stay in Roam");
        assert.equal(sent[1].disable_notification, false);
        assert.equal(state.delivery, "sent");
        const scheduled = await pi.taskState();
        assert.equal(scheduled.idle, true);
        const request = {
          conversation: scheduled.main,
          task: true,
          id: "scheduled-fixture",
          tag: "Scheduled task fixture",
          started: Date.now(),
        };
        await pi.send({ ...request, text: "Synthetic task" });
        for (let n = 0; n < 60; n++) {
          const reply = await pi.inspect(request);
          if (reply.kind === "reply") {
            assert.equal(reply.text, "Synthetic summary");
            break;
          }
          await delay(100);
        }
        assert.equal((await pi.inspect(request)).kind, "reply");
        const background = {
          ...request,
          id: "fresh-1",
          tag: "Scheduled fresh 1",
        };
        const lane = await pi.launch({ ...background, text: "Separate task" });
        assert.notEqual(lane, scheduled.main);
        for (let i = 0; i < 60; i++) {
          const r = await pi.inspect({ ...background, lane });
          if (r.kind === "reply") break;
          await delay(100);
        }
        assert.equal(
          (await pi.inspect({ ...background, lane })).text,
          "Hello from Pi",
        );
        assert.equal((await pi.inspect(request)).text, "Synthetic summary");
      },
      ctx,
      { principal },
    );
  },
);
