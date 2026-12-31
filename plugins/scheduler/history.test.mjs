import { test } from "node:test";
import assert from "node:assert/strict";
import { channel } from "node:diagnostics_channel";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  withTicks,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  owner,
  person,
  thingsStore,
  testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { History, Tools } from "./contract.ts";
import { openAgenda } from "./core.ts";

const now = Date.UTC(2030, 1, 1, 11);
const at = now + 60000;
function task(db, scope, isolated, target = "main") {
  const run = (op, fields, time) => db.handle({ scope, op, ...fields }, time);
  run(
    "manage",
    { input: { action: "propose", text: "fixture only", when: "1m" } },
    now,
  );
  const [row] = run("rows", {}, now);
  assert.equal(
    run(
      "enableTask",
      { target: "main", isolated, id: row.id, snapshot: JSON.stringify(row) },
      now,
    ),
    true,
  );
  return run("claimTask", { target, isolation: true }, at);
}

test("dispatch is not a result; the optional callback is bounded, restart-safe and never changes Telegram history", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "history-"));
  const path = join(dir, "db");
  let db = openAgenda(path);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true });
  });
  const scope = "fixture";
  const recent = () => db.recent(scope);
  const first = task(db, scope, true);
  const expected = {
    at,
    kind: "isolated",
    status: "claimed",
    dispatched: false,
  };
  assert.deepEqual(recent(), [expected]);
  assert.equal(Object.keys(first).includes("dispatched"), false);
  first.dispatched();
  first.dispatched();
  assert.deepEqual(recent(), [{ ...expected, dispatched: true }]);
  assert.equal(
    db.handle({ op: "rows", history: true, scope }).events[0].status,
    "claimed",
  );
  assert.equal(
    db.handle({ op: "claimTask", scope, target: "main", isolation: true }, at),
    null,
  );
  db.close();
  assert.doesNotThrow(first.dispatched);
  db = openAgenda(path);
  assert.deepEqual(recent(), [{ ...expected, dispatched: true }]);
  const finish = ({ ticket }, status) =>
    db.handle({ op: "finish", scope, ticket, status }, at);
  finish(first, "answered");
  assert.deepEqual(recent(), [
    { ...expected, dispatched: true, status: "answered" },
  ]);
  finish(first, "delivery uncertain");
  assert.equal(recent()[0].status, "uncertain");
  const main = task(db, scope, false);
  finish(main, "unconfirmed");
  main.dispatched();
  assert.deepEqual(recent()[0], {
    ...expected,
    kind: "main",
    status: "unconfirmed",
  });
  const silent = task(db, scope, true);
  silent.dispatched();
  finish(silent, "silent");
  assert.equal(recent()[0].status, "silent");
  const skip = task(db, scope, true, "changed");
  assert.equal(skip.dispatched, undefined);
  assert.equal(recent()[0].status, "skipped");
  finish(task(db, scope, false), "untrusted failure text");
  assert.deepEqual(recent()[0], {
    ...expected,
    kind: "main",
    status: "unknown",
  });
  task(db, "other", true);
  for (let i = 0; i < 55; i++) {
    db.handle(
      {
        op: "manage",
        scope,
        input: { action: "create", text: "fixture", when: "1m" },
      },
      now,
    );
    const { ticket } = db.handle({ op: "claim", scope }, at + i);
    db.handle({ op: "finish", ticket, scope, ok: true }, at + i);
  }
  assert.equal(recent().length, 50);
  assert.deepEqual(recent()[0], {
    at: at + 54,
    kind: "reminder",
    status: "sent",
    dispatched: false,
  });
  assert.equal(db.recent("other").length, 1);
  const raw = new DatabaseSync(path, { readOnly: true });
  try {
    assert.equal(
      raw.prepare("SELECT COUNT(*) n FROM cron_dispatch").get().n,
      51,
    );
  } finally {
    raw.close();
  }
});

test(
  "native History checks private owner, exact live binding and inherited exclusions on every read",
  { timeout: 30000 },
  async (t) => {
    const server = await testServer(
      { plugins: [fileURLToPath(new URL("./", import.meta.url))] },
      ctx,
    );
    t.after(() => server.close(ctx));
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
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
    const scope = (who = admin.person, topic = 0) =>
      JSON.stringify([session, who, "12345", "42", topic]);
    const bus = channel("forge.telegram.scheduler.v1");
    const offers = [];
    const respond = (q) => {
      if (
        q.op !== "history" ||
        q.session !== session ||
        q.person !== admin.person
      )
        return;
      q.call = () => assert.fail("no fallback to management");
      q.offers.push(...offers);
    };
    bus.subscribe(respond);
    t.after(() => bus.unsubscribe(respond));
    const db = new DatabaseSync(
      join(server.dataDir, "server", "forge-scheduler", "agenda.sqlite"),
    );
    try {
      const insert = db.prepare("INSERT INTO history VALUES(?, ?, ?, ?)");
      insert.run(scope(), 1, at, "enviado");
      insert.run(scope(), 2, at + 1, "synthetic private error");
      insert.run(scope(guest.person), 3, at + 2, "failed");
      insert.run(scope(admin.person, 1), 4, at + 3, "silent");
    } finally {
      db.close();
    }
    const denied = { available: false, events: [] };
    const read = async (root) =>
      (await root.get(History, { session })).recent({}, root);
    await assert.rejects((await server.client(guest, ctx)).root(read, ctx));
    await assert.rejects(
      server.host.root(read, ctx, { principal: { kind: "worker", session } }),
    );
    await (
      await server.client(admin, ctx)
    ).root(async (root) => {
      const api = await root.get(History, { session });
      const get = () => api.recent({}, root);
      assert.deepEqual(await get(), denied);
      const offer = { scope: scope(), check: async () => true };
      offers.push(offer);
      const ok = {
        available: true,
        events: [
          { at: at + 1, kind: "legacy", status: "unknown", dispatched: false },
          { at, kind: "legacy", status: "sent", dispatched: false },
        ],
      };
      assert.deepEqual(await get(), ok);
      offers.push(offer);
      assert.deepEqual(await get(), denied);
      offers.pop();
      offers[0] = { ...offer, scope: scope(guest.person) };
      assert.deepEqual(await get(), denied);
      offers[0] = { ...offer, check: async () => false };
      assert.deepEqual(await get(), denied);
      offers[0] = {
        ...offer,
        check: async () => {
          offers.pop();
          return true;
        },
      };
      assert.deepEqual(await get(), denied);
      offers.push(offer);
      const list = await root.get(ThingsList, {
        workspace: session,
        kind: Tools.name,
        from: "",
      });
      const { rows } = await until(list.list, (v) => v.rows.length > 0, root);
      const thing = rows[0].thing;
      const parent = await root.get(Workspace, { workspace: project });
      offers[0] = {
        ...offer,
        check: async () => {
          await parent.hideThing({ thing, shown: false }, root);
          return true;
        },
      };
      assert.deepEqual(await get(), denied);
      await parent.hideThing({ thing, shown: true }, root);
      offers[0] = offer;
      assert.deepEqual(await get(), ok);
      for (const workspace of [session, project]) {
        const place = await root.get(Workspace, { workspace });
        await place.hideThing({ thing, shown: false }, root);
        assert.deepEqual(await get(), denied);
        await place.hideThing({ thing, shown: true }, root);
        assert.deepEqual(await get(), ok);
      }
      const place = await root.get(Workspace, { workspace: session });
      await withTicks(place, "share").setRole(
        { party: { kind: "person", person: guest.person }, role: "viewer" },
        root,
      );
      assert.deepEqual(await get(), denied);
    }, ctx);
  },
);
