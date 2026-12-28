import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
import { SessionPresence } from "@earendil-works/pi-roam/v1/sessions";
import { session, pollUntilDone } from "./session-fixture.mjs";
import { step } from "./bridge.ts";
import { mockApi, privateMessage } from "./fixtures.mjs";
test(
  "Pi Roam session: Telegram text → agent → matching final answer",
  { timeout: 45000 },
  async (t) => {
    const {
      server,
      principal,
      provider,
      cfg: c,
      pi,
    } = await session(t, "Test", () => [
      "Hello from Pi",
      "Stay in Roam",
      "Synthetic summary",
    ]);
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
    const api = mockApi(c, (method, body) => {
      if (method === "getUpdates")
        return [
          {
            update_id: number,
            message: privateMessage(100, "Hello from Telegram"),
          },
        ];
      if (method !== "sendMessage") throw Error("unexpected API method");
      sent.push(body);
      return { message_id: 200 };
    });
    let state = { since: 1, offset: 0 };
    const turn = () =>
      step(
        c,
        state,
        async (next) => {
          state = next;
        },
        api,
        pi,
      );
    await pollUntilDone(await turn(), 50, 100);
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
          session: c.session,
        });
        await until(presence.count, (n) => n === 1, root);
        number = 12;
        await pollUntilDone(await turn(), 50, 100);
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
