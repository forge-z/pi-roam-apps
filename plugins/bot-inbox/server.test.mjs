import test from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { fileURLToPath } from "node:url";
import { hash } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  BACKGROUND_CONTEXT as ctx,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  person,
  testServer,
  thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { Availability, History } from "./plugin.ts";
import { fingerprint } from "./inbox.ts";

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

test("held History requires a private owner, current pairing and live chat/project access", async (t) => {
  const server = await testServer({ plugins: [import.meta.dirname] }, ctx);
  t.after(() => server.close(ctx));
  const admin = await owner(server, ctx);
  const guest = await person(server, { name: "Guest" }, ctx);
  const store = await thingsStore(server.host, ctx);
  const make = (kind, workspace, input) =>
    store.makeWorkspace(
      {
        kind: kind.name,
        workspace,
        name: "Example",
        input,
        by: { kind: "person", person: admin.person },
      },
      ctx,
    );
  const project = await make(Project, store.pi, { folder: server.home });
  const session = await make(SessionWorkspace, project, {
    model: null,
    location: null,
    shared: false,
  });
  const scope = "synthetic-private-pairing";
  const binding = fingerprint(session, admin.person, hash("sha256", scope));
  const at = Date.now() - 1000;
  const db = new DatabaseSync(
    join(server.dataDir, "server", "forge-bot-inbox", "inbox.sqlite"),
  );
  try {
    db.prepare(
      `INSERT INTO inbox_watch(scope,grant,pin,mode,due,expires) VALUES(?,'sample','private','agent',?,?)`,
    ).run(binding, at, at + 86400000);
    db.exec("INSERT INTO inbox_dispatch VALUES('sample', 3, 1)");
    db.prepare(
      "INSERT INTO inbox_history VALUES('sample', 3, ?, 1, 'answered')",
    ).run(at);
  } finally {
    db.close();
  }
  const bus = channel("forge.telegram.scheduler.v1");
  let current = scope,
    live = true,
    count = 1,
    switchPairing = false;
  const answer = (q) => {
    if (
      q.op !== "history" ||
      q.session !== session ||
      q.person !== admin.person
    )
      return;
    for (let i = 0; i < count; i++)
      q.offers.push({
        scope: current,
        check: async () => {
          if (switchPairing) current = "other";
          return live;
        },
      });
  };
  const outsider = await server.client(guest, ctx);
  await assert.rejects(
    outsider.root(
      async (root) => (await root.get(History, { session })).read({}, root),
      ctx,
    ),
  );
  const client = await server.client(admin, ctx);
  await client.root(async (root) => {
    const ref = await root.get(History, { session });
    const read = () => ref.read({}, root);
    const missing = { linked: false, rows: [] };
    const visible = {
      linked: true,
      rows: [{ at, kind: "reply", status: "completed" }],
    };
    assert.deepEqual(await read(), missing);
    bus.subscribe(answer);
    t.after(() => bus.unsubscribe(answer));
    assert.deepEqual(await read(), visible);
    switchPairing = true;
    assert.deepEqual(await read(), missing);
    switchPairing = false;
    assert.deepEqual(await read(), { linked: true, rows: [] });
    current = scope;
    live = false;
    assert.deepEqual(await read(), missing);
    live = true;
    count = 2;
    assert.deepEqual(await read(), missing);
    count = 1;
    const { thing } = (await store.placesIn(store.pi, ctx)).find(
      (r) => r.kind === Availability.name,
    );
    for (const workspace of [session, project]) {
      const place = await root.get(Workspace, { workspace });
      await place.hideThing({ thing, shown: false }, root);
      await assert.rejects(read());
      await place.hideThing({ thing, shown: true }, root);
      assert.deepEqual(await read(), visible);
    }
    const place = await root.get(Workspace, { workspace: session });
    await place.setRole(
      { party: { kind: "person", person: guest.person }, role: "viewer" },
      root,
    );
    await assert.rejects(read());
  }, ctx);
});
