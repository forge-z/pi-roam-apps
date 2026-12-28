import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { channel } from "node:diagnostics_channel";
import test from "node:test";
import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { Availability } from "../plugins/usage/plugin.ts";
import { Availability as Speed } from "../plugins/token-speed/plugin.ts";
import { person } from "@earendil-works/pi-roam/v1/testing";
import {
  roam,
  gateSwitches,
  lookup,
  shown as isShown,
} from "./fixtures/roam.mjs";
import { Quotas } from "../plugins/usage/contract.ts";
import { panel } from "../plugins/telegram/menu.ts";
test("native quota remote rejects guests and registers a Status source", async (t) => {
  const original = process.env.HOME;
  const temp = await mkdtemp(join(tmpdir(), "quota-home-"));
  process.env.HOME = temp;
  t.after(async () => {
    if (original === undefined) delete process.env.HOME;
    else process.env.HOME = original;
    await rm(temp, { recursive: true, force: true });
  });
  const app = await roam(t, ["usage", "token-speed"], { model: false });
  const { server, admin } = app;
  const guest = await person(server, { name: "Guest" }, ctx);
  const session = await app.session();
  const toggle = await gateSwitches(app, session, [Availability, Speed]);
  const read = async (by) =>
    (await server.client(by, ctx)).root(
      async (root) => (await root.get(Quotas, { session })).read({}, root),
      ctx,
    );
  await assert.rejects(() => read(guest));
  assert.equal(await read(admin), "[]");
  const dir = join(temp, ".pi-usage");
  await mkdir(dir, { mode: 0o700 });
  await writeFile(join(dir, "enabled.json"), JSON.stringify({ claude: true }), {
    mode: 0o600,
  });
  await writeFile(
    join(dir, "claude.json"),
    JSON.stringify({
      rate_limits: { five_hour: { used_percentage: 24 } },
      discard: "private",
    }),
    { mode: 0o600 },
  );
  const data = await read(admin);
  assert.doesNotMatch(data, /private/);
  assert.equal(JSON.parse(data)[0].rows[0].used, 24);
  const bus = channel("forge.usage.status.v2");
  assert.equal(bus.hasSubscribers, true);
  const status = async () => {
    const offers = [];
    bus.publish({ offers });
    assert.equal(offers.length, 1);
    return offers[0](session);
  };
  assert.match(await status(), /Claude/);
  const client = await server.client(admin, ctx);
  await client.root(async (root) => {
    const set = (kind, on) => toggle(root, session, kind, on);
    const speed = await lookup(root, session, Speed.name);
    const shown = () => isShown(root, speed);
    assert.equal(await shown(), true);
    await set(Speed, false);
    assert.equal(await shown(), false);
    assert.match(await status(), /Claude/);
    await set(Availability, false);
    await assert.rejects(read(admin));
    await assert.rejects(status());
    await set(Speed, true);
    assert.equal(await shown(), true);
    await set(Availability, true);
    assert.match(await status(), /Claude/);
  }, ctx);
});
test("Status folds in a single private offer only; no quotas on missing, changed or shared main", async () => {
  const bus = channel("forge.usage.status.v2");
  let calls = 0;
  const offer = (q) =>
    q.offers.push(async () => {
      calls++;
      return "Usage · used\nChatGPT\n5h 20%";
    });
  let label = "";
  const api = {
    controls: async (text) => {
      label = text;
      return 1;
    },
  };
  const run = async (privateMain, usage) => {
    await panel(
      { token: "fixture", usage },
      { main: async () => "1", privateMain },
      api,
      {},
      "status",
      Date.now(),
    );
    return label;
  };
  const ok = async () => "1";
  assert.doesNotMatch(await run(ok), /Usage/);
  bus.subscribe(offer);
  try {
    assert.doesNotMatch(
      await run(async () => {
        throw Error();
      }),
      /Usage/,
    );
    assert.doesNotMatch(await run(ok, false), /Usage/);
    assert.equal(calls, 0);
    assert.match(await run(ok), /ChatGPT/);
    let n = 0;
    assert.doesNotMatch(await run(async () => String(++n)), /Usage/);
  } finally {
    bus.unsubscribe(offer);
  }
});
