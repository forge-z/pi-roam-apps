import { createHmac } from "node:crypto";
import { contribute, plugin } from "@earendil-works/pi-roam/v1";
import { PublicAddresses, Http } from "@earendil-works/pi-roam/v1/server";
import { hookPath } from "./monitor.ts";
let router,
  items,
  failRemove = false,
  loseReply = false,
  repeated = 0;
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
// kindServer omits the built-in vault. Exercise its interface with synthetic bytes only.
const vault = defineFacet((host) => {
  items = new Map();
  contribute(host, plugin("pi.secrets").id("fixture"), (self) => {
    router = self.registry(Http);
    self.contribute(PublicAddresses, {
      kind: "host",
      origin: "https://fixture.example",
    });
  });
  host.serve(Secrets, () => ({
    put: async ({ value }) => {
      const token = crypto.randomUUID();
      items.set(token, value.slice());
      return token;
    },
    get: async ({ token }) => items.get(token).slice(),
    remove: async ({ token }) => {
      if (failRemove) throw Error("temporary failure");
      if (!items.delete(token)) repeated++;
      if (loseReply) throw Error("lost reply after removal");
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
    const call = (operation, data = {}, confirm = false) =>
      ref.call({ operation, json: JSON.stringify(data), confirm }, ctx);
    const fixture = () => ({
      id: "monitor-test",
      status: "active",
      name: "Synthetic",
      webhookSecret: "synthetic-signature-material",
    });
    const endpoint = router.value.route("POST", hookPath);
    assert.ok(endpoint?.crossSite);
    const original = globalThis.fetch;
    try {
      let request;
      globalThis.fetch = async (_, init) => {
        request = JSON.parse(init.body);
        return Response.json(fixture());
      };
      const data = {
        body: {
          search: { query: "public research" },
          trigger: { type: "interval", period: "1d" },
        },
      };
      assert.notEqual((await call("subscribe", data)).status, "ok");
      assert.equal(request, undefined);
      const created = await call("subscribe", data, true);
      assert.equal(created.status, "ok");
      assert.equal(request.webhook.url, "https://fixture.example" + hookPath);
      // A duplicate remote ID must not displace the existing signing key.
      failRemove = true;
      assert.notEqual((await call("subscribe", data, true)).status, "ok");
      assert.equal(items.size, 3);
      failRemove = false;
      assert.equal((await call("feed")).status, "ok");
      assert.equal(items.size, 2);
      assert.ok(!created.json.includes("synthetic-signature-material"));
      for (const total of [0.01, 0, -1, "0.50", null]) {
        globalThis.fetch = async () =>
          Response.json({ costDollars: { total } });
        assert.equal(
          (await call("search", { body: { query: "public" } })).status,
          "ok",
        );
      }
    } finally {
      globalThis.fetch = original;
    }
    const event = {
      object: "event",
      type: "monitor.run.completed",
      id: "delivery-test",
      createdAt: new Date().toISOString(),
      data: {
        id: "run-test",
        monitorId: fixture().id,
        status: "completed",
        output: { results: [{ title: "News", url: "https://news.example/" }] },
      },
    };
    const raw = Buffer.from(JSON.stringify(event, null, 2));
    const post = async (bytes, key, offset = 0) => {
      const time = Math.floor(Date.now() / 1000) + offset;
      const mac = createHmac("sha256", key)
        .update(time + ".")
        .update(raw)
        .digest("hex");
      const req = {
        headers: new Headers({
          "Exa-Signature": `t=${time},v1=${mac}`,
          "Exa-Webhook-Format": "monitor-event.v1",
        }),
        body: async function* (cap) {
          assert.equal(cap, 1048576);
          yield bytes;
        },
      };
      return k.host.root((root) => endpoint.handler(req, root), context);
    };
    const signing = fixture().webhookSecret;
    assert.equal((await post(raw, "wrong")).status, 401);
    assert.equal((await post(raw, signing, -500)).status, 401);
    assert.equal(
      (await post(Buffer.concat([raw, Buffer.from(" ")]), signing)).status,
      401,
    );
    for (let i = 0; i < 2; i++)
      assert.equal((await post(raw, signing)).kind, "json");
    const history = JSON.parse((await call("feed", { id: fixture().id })).json);
    assert.equal(history.monitors[0].runs.length, 1);
    assert.equal(history.monitors[0].runs[0].items[0].title, "News");
    assert.equal(history.usage.usd, 0.01);
    assert.equal(history.usage.calls, 2);
    assert.ok(!JSON.stringify(history).includes(signing));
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
    failRemove = true;
    assert.equal(await ref.connect({ key: "" }, ctx), "ok");
    assert.equal(items.size, 2);
    failRemove = false;
    assert.equal(
      await ref.connect({ key: "synthetic-next-credential" }, ctx),
      "ok",
    );
    assert.equal(items.size, 1);
    loseReply = true;
    assert.equal(
      await ref.connect({ key: "synthetic-replacement" }, ctx),
      "ok",
    );
    assert.equal(items.size, 1);
    loseReply = false;
    await ref.call({ operation: "feed" }, ctx);
    assert.equal(repeated, 1);
    const swaps = await Promise.all(
      ["first", "second"].map((name) =>
        ref.connect({ key: "synthetic-key-" + name }, ctx),
      ),
    );
    assert.ok(swaps.includes("ok"));
    assert.equal(items.size, 1);
    assert.deepEqual(
      JSON.parse((await ref.call({ operation: "feed" }, ctx)).json).monitors,
      [],
    );
    assert.equal(await ref.connect({ key: "" }, ctx), "ok");
    assert.equal(items.size, 0);
    await until(ref.connected, (v) => !v, within("removed", ctx));
  });
});
