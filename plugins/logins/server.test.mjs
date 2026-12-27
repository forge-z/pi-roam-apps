import { channel } from "node:diagnostics_channel";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { until, Workspace, withTicks } from "@earendil-works/pi-roam/v1";
import { thingsStore, within } from "@earendil-works/pi-roam/v1/testing";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { Index } from "./server.ts";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { Availability, Account, Logins } from "./contract.ts";
const fixture = {
  id: "",
  revision: "",
  name: "Example",
  url: "https://example.org/login",
  username: "synthetic-user",
  password: "synthetic-only",
};
test("isolated Pi vault: access, validation, private results, conflict and deletion", async (t) => {
  let server = await testServer(
    { plugins: [fileURLToPath(new URL("./", import.meta.url))] },
    ctx,
  );
  t.after(() => server.close(ctx));
  const ready = () =>
    server.host.root(async (root) => {
      const v = await root.get(OneThing, { kind: FileVaultKind.name });
      await until(v.thing, (id) => !!id, within("file vault", root));
      const seed = await root.get(OneThing, { kind: Availability.name });
      await until(seed.thing, (id) => !!id, within("Logins seed", root));
    }, ctx);
  const admin = await owner(server, ctx),
    other = await person(server, { name: "Other" }, ctx);
  const call = (principal, method, data = {}) =>
    server.host.root(
      async (root) => (await root.get(Account, {}))[method](data, root),
      ctx,
      { principal },
    );
  const list = () => call(admin, "list"),
    save = (data) => call(admin, "save", data);
  await assert.rejects(call(other, "list"));
  await assert.rejects(call(other, "save", fixture));
  await assert.rejects(
    call({ kind: "worker", session: crypto.randomUUID() }, "list"),
  );
  assert.deepEqual(await list(), []);
  for (const url of [
    "http://example.org",
    "https://name@example.org",
    "https://example.org/?q=demo",
    "javascript:void(0)",
    "https://example.org/#demo",
  ])
    assert.notEqual(await save({ ...fixture, url }), "ok");
  assert.notEqual(await save({ ...fixture, password: "" }), "ok");
  // The isolated Pi seeds its file vault asynchronously. Never retry a write blindly.
  await ready();
  assert.equal(await save(fixture), "ok");
  // Crash after staging a fresh token, before publishing its login.
  const abandoned = await server.host.root(async (root) => {
    const thing = (await root.get(OneThing, { kind: Logins.name })).thing.value;
    const vault = await root.get(Secrets, {});
    const token = await vault.put({ thing, value: new Uint8Array([1]) }, root);
    await (
      await root.get(Index, {})
    ).stage({ person: admin.person, handle: token }, root);
    return { thing, token };
  }, ctx);
  server = await server.restart(ctx);
  await ready();
  const first = (await list())[0];
  assert.deepEqual(Object.keys(first).sort(), [
    "id",
    "name",
    "revision",
    "url",
  ]);
  await server.host.root(async (root) => {
    const vault = await root.get(Secrets, {});
    await assert.rejects(vault.get(abandoned, root));
    const index = await root.get(Index, {});
    assert.deepEqual(await index.pending({ person: admin.person }, root), []);
    // A delayed publication cannot recreate a reference after recovery.
    assert.notEqual(
      await index.change(
        {
          person: admin.person,
          id: first.id,
          revision: first.revision,
          next: first,
          handle: abandoned.token,
        },
        root,
      ),
      "ok",
    );
    // Conflicting journal evidence must never authorize deleting a live login.
    const handle = await index.matching(
      {
        person: admin.person,
        id: first.id,
        revision: first.revision,
        origin: new URL(first.url).origin,
      },
      root,
    );
    assert.ok(handle);
    await index.stage({ person: admin.person, handle }, root);
    assert.deepEqual(await index.pending({ person: admin.person }, root), []);
  }, ctx);
  assert.equal(first.name, fixture.name);
  assert.equal(first.url, fixture.url);
  // This server is temporary and contains synthetic data only. No secret leaves the adapter callback.
  const store = await thingsStore(server.host, ctx);
  const session = await store.makeWorkspace(
    {
      workspace: store.pi,
      kind: SessionWorkspace.name,
      name: "Example",
      input: { model: null, location: null, shared: false },
      by: { kind: "person", person: admin.person },
    },
    ctx,
  );
  const adapters = [];
  channel("forge.logins.browser.v1").publish(adapters);
  assert.equal(adapters.length, 1);
  const adapter = adapters[0],
    origin = new URL(fixture.url).origin;
  const inspect = (principal, fn) => server.host.root(fn, ctx, { principal });
  await assert.rejects(
    inspect(other, (root) => adapter.choices(root, origin, session)),
  );
  await inspect(admin, async (root) => {
    assert.deepEqual(
      await adapter.choices(root, "https://sub.example.org", session),
      [],
    );
    const [item] = await adapter.choices(root, origin, session);
    assert.equal(item.id, first.id);
    assert.equal(
      await adapter.fill(
        root,
        { ...item, origin: "https://elsewhere.example" },
        () => assert.fail(),
        session,
      ),
      false,
    );
    assert.equal(
      await adapter.fill(
        root,
        { ...item, origin },
        async (username, password) =>
          username === fixture.username && password === fixture.password,
        session,
      ),
      true,
    );
  });
  const rename = { ...first, name: "Renamed", username: "", password: "" };
  const worker = { kind: "worker", session };
  const choice = {
    days: 30,
    id: first.id,
    revision: first.revision,
    origin,
    url: fixture.url,
    shape: "synthetic-form",
  };
  const grant = (who) =>
    inspect(who, (root) => adapter.grant(root, session, choice));
  const use = (who, url, fn = () => assert.fail()) =>
    inspect(who, (root) => adapter.submit(root, origin, url, fn));
  assert.equal(adapter.grantDays, 30);
  assert.equal(
    await inspect(admin, (root) =>
      adapter.grant(root, session, { ...choice, days: 7 }),
    ),
    false,
  );
  await assert.rejects(grant(worker));
  await assert.rejects(grant(other));
  assert.equal(await use(worker, fixture.url), false);
  assert.equal(await grant(admin), true);
  assert.equal(
    await use({ ...worker, session: crypto.randomUUID() }, fixture.url),
    false,
  );
  assert.equal(await use(worker, fixture.url + "2"), false);
  assert.equal(await use(worker, "https://other.example/login"), false);
  assert.equal(
    await inspect(admin, (root) => adapter.allowed(root, session, origin)),
    true,
  );
  const now = Date.now();
  const visibility = async (shown) =>
    inspect(admin, async (root) => {
      const seed = await root.get(OneThing, { kind: Availability.name });
      const place = withTicks(
        await root.get(Workspace, { workspace: session }),
        "hide",
      );
      await place.hideThing({ thing: seed.thing.value, shown }, root);
    });
  await visibility(false);
  assert.equal(await use(worker, fixture.url), false);
  assert.equal(await grant(admin), false);
  await inspect(admin, async (root) => {
    assert.deepEqual(await adapter.choices(root, origin, session), []);
    assert.equal(
      await adapter.fill(
        root,
        { ...first, origin },
        () => assert.fail(),
        session,
      ),
      false,
    );
  });
  await visibility(true);
  const clock = t.mock.method(Date, "now", () => now + 29 * 86400000);
  try {
    const allowed = () =>
      inspect(admin, (root) => adapter.allowed(root, session, origin));
    assert.equal(await allowed(), true);
    clock.mock.mockImplementation(() => now + 30 * 86400000);
    assert.equal(await allowed(), false);
  } finally {
    clock.mock.restore();
  }
  await inspect(admin, (root) => adapter.revoke(root, session, origin));
  assert.equal(await use(worker, fixture.url), false);
  assert.equal(await grant(admin), true);
  assert.equal(
    await use(
      worker,
      fixture.url,
      async (shape, user, password, valid) =>
        shape === choice.shape &&
        user === fixture.username &&
        password === fixture.password &&
        (await valid()),
    ),
    true,
  );
  assert.equal(await use(worker, fixture.url), false);
  assert.notEqual(
    await save({ ...rename, url: "https://elsewhere.example/" }),
    "ok",
  );
  assert.equal(await save(rename), "ok");
  assert.equal(
    await inspect(admin, (root) => adapter.allowed(root, session, origin)),
    false,
  );
  assert.equal(await grant(admin), false);
  assert.notEqual(await save({ ...fixture, ...first }), "ok");
  await inspect(admin, async (root) =>
    assert.equal(
      await adapter.fill(
        root,
        { ...first, origin },
        () => assert.fail(),
        session,
      ),
      false,
    ),
  );
  const renamed = (await list())[0];
  assert.equal(renamed.name, "Renamed");
  const edits = await Promise.all(
    ["First", "Second"].map((name) => save({ ...fixture, ...renamed, name })),
  );
  assert.equal(edits.filter((v) => v === "ok").length, 1);
  const remove = ({ id, revision }) => call(admin, "remove", { id, revision });
  assert.notEqual(await remove(first), "ok");
  assert.equal(await remove((await list())[0]), "ok");
  assert.deepEqual(await list(), []);
  // Multiple HTTPS addresses share one vault entry, never an automatic grant.
  const alias = "https://www.example.org",
    aliasPage = alias + "/login";
  for (const bad of [
    "http://www.example.org",
    "https://*.example.org",
    "https://www.example.org/?x=1",
    "https://name@example.org",
    "https://EXAMPLE.org:443/login",
  ]) {
    assert.notEqual(await save({ ...fixture, websites: [bad] }), "ok");
  }
  assert.notEqual(
    await save({ ...fixture, websites: [alias, alias + "/"] }),
    "ok",
  );
  assert.equal(
    await save({
      ...fixture,
      websites: [aliasPage, "https://portal.example.org"],
    }),
    "ok",
  );
  server = await server.restart(ctx);
  await ready();
  const [multi] = await list();
  assert.deepEqual(multi.websites, [aliasPage, "https://portal.example.org/"]);
  const active = [];
  channel("forge.logins.browser.v1").publish(active);
  assert.equal(active.length, 1);
  const broker = active[0];
  const permission = {
    ...choice,
    id: multi.id,
    revision: multi.revision,
    url: aliasPage,
    origin: alias,
  };
  await inspect(admin, async (root) => {
    assert.equal((await broker.choices(root, alias, session)).length, 1);
    assert.equal((await broker.choices(root, origin, session)).length, 1);
    assert.equal(
      (await broker.choices(root, "https://other.example.org", session)).length,
      0,
    );
    assert.equal(
      await broker.fill(
        root,
        permission,
        async (u, p) => u === fixture.username && p === fixture.password,
        session,
      ),
      true,
    );
    assert.equal(await broker.grant(root, session, permission), true);
    assert.equal(await broker.allowed(root, session, origin), false);
  });
  assert.equal(
    await inspect(worker, (root) =>
      broker.submit(
        root,
        alias,
        aliasPage,
        async (_, u, p, valid) =>
          u === fixture.username && p === fixture.password && (await valid()),
      ),
    ),
    true,
  );
  const unchanged = { ...multi, username: "", password: "" };
  assert.notEqual(
    await save({ ...unchanged, websites: ["https://other.example.org"] }),
    "ok",
  );
  assert.equal(
    await save({ ...unchanged, websites: ["https://portal.example.org/"] }),
    "ok",
  );
  await inspect(admin, async (root) => {
    assert.equal(await broker.allowed(root, session, alias), false);
    assert.equal((await broker.choices(root, alias, session)).length, 0);
    assert.equal(
      await broker.fill(root, permission, () => assert.fail(), session),
      false,
    );
    assert.equal(
      (await broker.choices(root, "https://portal.example.org", session))
        .length,
      1,
    );
  });
  assert.equal(await remove((await list())[0]), "ok");
  assert.deepEqual(await list(), []);
});
