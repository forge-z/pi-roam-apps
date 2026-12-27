import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Availability as BridgeAccess } from "../plugins/telegram/plugin.ts";
import {
  ThingsList,
  until,
  BACKGROUND_CONTEXT as ctx,
} from "@earendil-works/pi-roam/v1";
import {
  within,
  testServer,
  testModelProvider,
  ids,
  TEST_MODEL_PROVIDER,
  callAnswer,
  owner,
} from "@earendil-works/pi-roam/v1/testing";
import { Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import {
  SessionWorkspace,
  AgentConversation,
} from "@earendil-works/pi-roam/v1/sessions";
import { adapter } from "../plugins/telegram/pi.ts";
import { step } from "../plugins/telegram/bridge.ts";
import { transport } from "../plugins/telegram/transport.ts";
const ROOT = fileURLToPath(new URL("../plugins/telegram/", import.meta.url));
test(
  "native Telegram input → private Ask card → one tool result and one final reply",
  { timeout: 45000 },
  async (t) => {
    const server = await testServer(
      {
        plugins: [
          ROOT,
          fileURLToPath(new URL("../plugins/ask/", import.meta.url)),
          TEST_MODEL_PROVIDER,
        ],
      },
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
        script: [
          callAnswer("codemode", {
            code: 'return await tools.forge__ask__tools__choose({question:"Qual formato?",choices:["Lista","Tabela"],language:"pt-BR"})',
          }),
          "Concluído",
        ],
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
    const sent = [],
      requests = [];
    let callback;
    const chat = { type: "private", id: 42 },
      from = { id: 42, is_bot: false };
    const original = {
      update_id: 11,
      message: { chat, from, date: 100, text: "Formato" },
    };
    const http = async (url, opts) => {
      const method = url.split("/").at(-1),
        body = JSON.parse(opts.body);
      requests.push({ method, body });
      let result = true;
      if (method === "getUpdates")
        result =
          body.offset >= 12
            ? [callback]
            : callback
              ? [original, callback]
              : [original];
      if (method === "sendMessage") {
        sent.push(body);
        result = { message_id: 200 };
        if (body.reply_markup)
          callback = {
            update_id: 12,
            callback_query: {
              id: "q",
              from,
              message: { chat, date: 101, message_id: 200 },
              data: body.reply_markup.inline_keyboard[1][0].callback_data,
            },
          };
      }
      return Response.json({ ok: true, result });
    };
    const api = transport(c, new AbortController().signal, http);
    let state = { since: 1, offset: 0 };
    const save = async (s) => {
      state = s;
    };
    const pending = await step(c, state, save, api, pi);
    for (let i = 0; i < 80; i++) {
      if (await pending.poll()) break;
      await delay(100);
    }
    assert.equal(state.offset, 12);
    assert.equal(sent.length, 2);
    assert.match(sent[0].text, /Qual formato/);
    assert.equal(sent[0].disable_notification, true);
    assert.equal(sent[1].text, "Concluído");
    assert.equal(
      requests.filter((x) => x.method === "answerCallbackQuery").length,
      1,
    );
    assert.ok(
      requests.some(
        (x) =>
          x.method === "getUpdates" &&
          x.body.timeout === 0 &&
          x.body.offset === 11,
      ),
    );
    await step(c, state, save, api, pi);
    assert.equal(state.offset, 13);
    assert.equal(sent.length, 2);
    const client = await server.client(principal, ctx);
    await client.root(async (root) => {
      const conv = await root.get(AgentConversation, {
        session: h.workspace,
        conversation: await pi.main(),
      });
      const { items } = await conv.entries({ limit: 20 }, root);
      const results = items.filter((e) => e.kind === "pi.tool-result");
      assert.equal(results.length, 1);
      assert.match(JSON.stringify(results[0].model), /Tabela/);
    }, ctx);
  },
);
