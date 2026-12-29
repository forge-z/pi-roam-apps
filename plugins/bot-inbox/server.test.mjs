import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";

test("standalone server makes no watch or subscription to the agenda and unloads cleanly", async () => {
  const inbox = channel("forge.bot-inbox.v1");
  const server = await testServer(
    { plugins: [fileURLToPath(new URL("./", import.meta.url))] },
    ctx,
  );
  try {
    const offers = [];
    inbox.publish({ offers });
    assert.equal(offers.length, 1);
    assert.equal(channel("forge.scheduler.telegram.v1").hasSubscribers, false);
    const link = {
      session: "fixture",
      owner: "fixture",
      target: "a".repeat(64),
      main: assert.fail,
    };
    assert.equal(offers[0].due(link), false);
  } finally {
    await server.close(ctx);
  }
  assert.equal(inbox.hasSubscribers, false);
});
