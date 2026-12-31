import { test } from "node:test";
import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { callAnswer } from "@earendil-works/pi-roam/v1/testing";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { plugin } from "./fixtures/roam.mjs";
import { step } from "../plugins/telegram/bridge.ts";
import { mockApi, privateMessage } from "../plugins/telegram/fixtures.mjs";
import {
  session,
  pollUntilDone,
} from "../plugins/telegram/session-fixture.mjs";

test(
  "native Telegram input → private Ask card → one tool result and one final reply",
  { timeout: 45000 },
  async (t) => {
    const {
      server,
      principal,
      cfg: c,
      pi,
    } = await session(
      t,
      "Test",
      () => [
        callAnswer("codemode", {
          code: 'return await tools.forge__ask__tools__choose({question:"Qual formato?",choices:["Lista","Tabela"],language:"pt-BR"})',
        }),
        "Concluído",
      ],
      { extraPlugins: [plugin("ask")] },
    );
    const sent = [],
      requests = [];
    let callback;
    const message = privateMessage(100, "Formato");
    const original = { update_id: 11, message };
    const api = mockApi(c, (method, body) => {
      requests.push({ method, body });
      if (method === "getUpdates") {
        if (body.offset >= 12) return [callback];
        return callback ? [original, callback] : [original];
      }
      if (method !== "sendMessage") return true;
      sent.push(body);
      if (body.reply_markup) {
        callback = {
          update_id: 12,
          callback_query: {
            id: "q",
            from: message.from,
            message: { chat: message.chat, date: 101, message_id: 200 },
            data: body.reply_markup.inline_keyboard[1][0].callback_data,
          },
        };
      }
      return { message_id: 200 };
    });
    let state = { since: 1, offset: 0 };
    const save = async (s) => {
      state = s;
    };
    await pollUntilDone(await step(c, state, save, api, pi), 80, 100);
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
        session: c.session,
        conversation: await pi.main(),
      });
      const { items } = await conv.entries({ limit: 20 }, root);
      const results = items.filter((e) => e.kind === "pi.tool-result");
      assert.equal(results.length, 1);
      assert.match(JSON.stringify(results[0].model), /Tabela/);
    }, ctx);
  },
);
