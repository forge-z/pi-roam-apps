import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
// kindServer omits the built-in vault. Exercise its interface with synthetic bytes only.
const vault = defineFacet((host) => {
  const items = new Map();
  host.serve(Secrets, () => ({
    put: async ({ value }) => {
      const token = crypto.randomUUID();
      items.set(token, value.slice());
      return token;
    },
    get: async ({ token }) => items.get(token).slice(),
    remove: async ({ token }) => {
      items.delete(token);
      return null;
    },
    keepOnly: async () => null,
    replace: async () => null,
    seal: async () => {},
    unseal: async () => {},
    stageRecoveryKey: async () => null,
    unstageRecoveryKey: async () => null,
  }));
});
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as context,
  until,
} from "@earendil-works/pi-roam/v1";
import { kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { Panel } from "./contract.ts";
import { exa } from "./plugin.ts";
import server from "./server.ts";
test("vault connection stays scoped and is removable", async (t) => {
  const root = fileURLToPath(new URL("./", import.meta.url));
  const k = await kindServer({ name: exa.name, root, server }, Panel, context, [
    { name: "pi.secrets", facet: vault },
  ]);
  t.after(() => k.close());
  const first = await k.person("Tester"),
    other = await k.person("Other");
  const id = await k.thingIn(k.pi);
  await k.holding(first, k.pi, id, async (ref, ctx) => {
    assert.equal(ref.connected.value, false);
    assert.equal(
      await ref.connect({ key: "synthetic-test-credential" }, ctx),
      "ok",
    );
    await until(ref.connected, (v) => v, within("connected", ctx));
    assert.equal(
      (await ref.call({ operation: "invalid" }, ctx)).status,
      "Unknown operation",
    );
  });
  await k.holding(other, k.pi, id, async (ref, ctx) => {
    assert.equal(
      (await ref.call({ operation: "invalid" }, ctx)).status,
      "Access denied",
    );
    assert.notEqual(await ref.connect({ key: "" }, ctx), "ok");
  });
  await k.holding(first, k.pi, id, async (ref, ctx) => {
    assert.equal(await ref.connect({ key: "" }, ctx), "ok");
    await until(ref.connected, (v) => !v, within("removed", ctx));
  });
});
