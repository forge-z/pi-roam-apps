import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { Readiness } from "./contract.ts";
test("native settings exposes only three file states to the owner and rejects a guest", async (t) => {
  const server = await testServer(
    { plugins: [fileURLToPath(new URL("./", import.meta.url))] },
    ctx,
  );
  t.after(() => server.close(ctx));
  const read = async (by) =>
    (await server.client(by, ctx)).root(
      async (root) => (await root.get(Readiness, {})).check({}, root),
      ctx,
    );
  await assert.rejects(() => readGuest());
  async function readGuest() {
    return read(await person(server, { name: "Guest" }, ctx));
  }
  const result = await read(await owner(server, ctx));
  assert.deepEqual(Object.keys(result).sort(), [
    "proactive",
    "scheduler",
    "telegram",
  ]);
  for (const s of Object.values(result))
    assert.ok(["missing", "blocked"].includes(s));
});
