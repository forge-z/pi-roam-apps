import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { channel } from "node:diagnostics_channel";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
test("server facet receives commands and unsubscribes", async () => {
  const bus = channel("forge.scheduler.telegram.v1");
  const server = await testServer(
    { plugins: [fileURLToPath(new URL("./", import.meta.url))] },
    ctx,
  );
  try {
    const q = {
      op: "command",
      scope: "fake",
      request: 1,
      text: "/agenda listar",
    };
    bus.publish(q);
    assert.match(q.result, /No reminders/);
  } finally {
    await server.close(ctx);
  }
  assert.equal(bus.hasSubscribers, false);
});
