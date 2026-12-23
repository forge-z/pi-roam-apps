import { channel } from "node:diagnostics_channel";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { FileVaultKind } from "@earendil-works/pi-roam/v1/secrets";
import { until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { testServer, owner, person } from "@earendil-works/pi-roam/v1/testing";
import { Account } from "./contract.ts";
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
  server = await server.restart(ctx);
  await ready();
  const first = (await list())[0];
  assert.deepEqual(Object.keys(first).sort(), [
    "id",
    "name",
    "revision",
    "url",
  ]);
  assert.equal(first.name, fixture.name);
  assert.equal(first.url, fixture.url);
  // This server is temporary and contains synthetic data only. No secret leaves the adapter callback.
  const adapters = [];
  channel("forge.logins.browser.v1").publish(adapters);
  assert.equal(adapters.length, 1);
  const adapter = adapters[0],
    origin = new URL(fixture.url).origin;
  const inspect = (principal, fn) => server.host.root(fn, ctx, { principal });
  await assert.rejects(inspect(other, (root) => adapter.choices(root, origin)));
  await inspect(admin, async (root) => {
    assert.deepEqual(
      await adapter.choices(root, "https://sub.example.org"),
      [],
    );
    const [item] = await adapter.choices(root, origin);
    assert.equal(item.id, first.id);
    assert.equal(
      await adapter.fill(
        root,
        { ...item, origin: "https://elsewhere.example" },
        () => assert.fail(),
      ),
      false,
    );
    assert.equal(
      await adapter.fill(
        root,
        { ...item, origin },
        async (username, password) =>
          username === fixture.username && password === fixture.password,
      ),
      true,
    );
  });
  const rename = { ...first, name: "Renamed", username: "", password: "" };
  const session = crypto.randomUUID();
  const worker = { kind: "worker", session };
  const choice = {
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
      await adapter.fill(root, { ...first, origin }, () => assert.fail()),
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
});
