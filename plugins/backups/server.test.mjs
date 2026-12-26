import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { Readiness, ReadinessV1 } from "./contract.ts";
test("native settings exposes only four file states to the owner and rejects a guest", async (t) => {
  const server = await testServer(
    { plugins: [fileURLToPath(new URL("./", import.meta.url))] },
    ctx,
  );
  t.after(() => server.close(ctx));
  const read = async (by, version = Readiness) =>
    (await server.client(by, ctx)).root(
      async (root) => (await root.get(version, {})).check({}, root),
      ctx,
    );
  const guest = await person(server, { name: "Guest" }, ctx);
  await assert.rejects(() => read(guest));
  await assert.rejects(() => read(guest, ReadinessV1));
  const admin = await owner(server, ctx);
  const result = await read(admin);
  assert.deepEqual(Object.keys(result).sort(), [
    "proactive",
    "scheduler",
    "skills",
    "telegram",
  ]);
  const { skills, ...primary } = result;
  assert.deepEqual(await read(admin, ReadinessV1), primary);
  for (const s of Object.values(result))
    assert.ok(["missing", "blocked"].includes(s));
});
