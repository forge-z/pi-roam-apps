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
  const rename = { ...first, name: "Renamed", username: "", password: "" };
  assert.notEqual(
    await save({ ...rename, url: "https://elsewhere.example/" }),
    "ok",
  );
  assert.equal(await save(rename), "ok");
  assert.notEqual(await save({ ...fixture, ...first }), "ok");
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
