import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { roam, seed, show } from "./fixtures/roam.mjs";
import { Availability } from "../plugins/bot-inbox/plugin.ts";
import { bindInbox, inboxBus } from "../plugins/telegram/inbox.ts";
import { panel } from "../plugins/telegram/menu.ts";

test("Bot Inbox without Scheduler: independent Tools entry, scoped exclusions, no mailbox without Executor", async (t) => {
  const app = await roam(t, ["bot-inbox", "telegram"], { model: false });
  const client = await app.server.client(app.admin, ctx);
  const project = await app.project(),
    session = await app.session(project),
    other = await app.session();
  assert.equal(channel("forge.scheduler.telegram.v1").hasSubscribers, false);
  const offers = [];
  inboxBus.publish({ offers });
  assert.equal(offers.length, 1);
  const [service] = offers;
  const c = {
    session,
    person: app.admin.person,
    token: "fixture:test",
    user: "42",
  };
  const pi = {
    main: async () => "main",
    privateMain: async () => "main",
    launch: assert.fail,
    taskState: assert.fail,
  };
  let buttons, body;
  const api = {
    controls: async (text, rows) => {
      buttons = rows.flat();
      body = text;
      return 7;
    },
  };
  bindInbox(
    c,
    "a".repeat(64),
    pi,
    api,
    async () => ({}),
    () => true,
  );
  const entry = async () => {
    await panel(c, pi, api, {}, "tools", 100);
    assert(!buttons.some((b) => b.text === "Crons"));
    return buttons.find((b) => b.text === "Bot Inbox");
  };
  await panel(c, pi, api, {}, (await entry()).callback_data, 101, 7);
  assert.match(body, /Bot Inbox app in Executor via MCP/);
  assert(!buttons.some((b) => b.text === "Watch & reply"));
  await client.root(async (root) => {
    const thing = await seed(root, app.store.pi, Availability.name);
    for (const scope of [session, project]) {
      await show(root, scope, thing, false);
      assert.equal(await entry(), undefined);
      assert(await service.available(other));
      await show(root, scope, thing, true);
      assert(await entry());
    }
  }, ctx);
  const old = channel("forge.scheduler.inbox.v1"),
    noop = () => {};
  old.subscribe(noop);
  try {
    assert.equal(await entry(), undefined);
  } finally {
    old.unsubscribe(noop);
  }
});
