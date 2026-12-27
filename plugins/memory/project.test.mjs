import test from "node:test";
import assert from "node:assert/strict";
import { projectContext } from "./project.ts";
import { update } from "./core.ts";
const note = (key, text) => ({
  key,
  text,
  revision: "r1",
  date: "today",
  source: "manual",
});
function held(depth, thing, notes) {
  const granted = new Set(["read", "write"]);
  return {
    depth,
    thing,
    workspace: "session",
    granted,
    ref: {
      granted,
      data: { value: JSON.stringify(notes) },
      async change(input) {
        const out = update(this.data.value, input);
        if (out.data) this.data.value = out.data;
        return out.status;
      },
    },
  };
}
function setup() {
  const local = held(0, "local", [
    note("memory.auto", "on:p"),
    note("db", "Redis"),
    note("local.test", "Docker"),
  ]);
  const parent = held(1, "parent", [
    note("db", "PostgreSQL"),
    note("deploy", "Docker release"),
    note("auto.style", "Docker"),
    note("memory.auto", "Docker"),
  ]);
  const root = held(2, "root", [note("root", "Docker")]);
  const run = (input = "Docker", person = "p", project = "project") =>
    projectContext(
      [local, parent, root],
      local,
      local.ref.data.value,
      person,
      input,
      project,
    );
  const send = (cmd) => run("Pi Memory: " + cmd).command({});
  return { local, parent, run, send };
}
test("explicit pin, local precedence, immediate parent only, revocation and unlink", async () => {
  const { parent, run, send } = setup();
  const keys = () =>
    run()
      .hits()
      .map((n) => n.key);
  await send("project root");
  assert.deepEqual(keys(), ["local.test"]);
  await send("project parent");
  assert.deepEqual(keys(), ["local.test", "deploy"]);
  assert.deepEqual(
    run("Docker", "p", "other-project")
      .hits()
      .map((n) => n.key),
    ["local.test"],
  );
  assert.deepEqual(run("PostgreSQL").hits(), []);
  assert.deepEqual(run("Docker", "other").hits(), []);
  parent.granted.clear();
  assert.deepEqual(keys(), ["local.test"]);
  await send("project off");
  parent.granted.add("read");
  assert.deepEqual(keys(), ["local.test"]);
});
test("promotion needs exact revision, target and write grant; no overwrite or source disclosure", async () => {
  const { parent, send } = setup();
  await send("project parent");
  const before = parent.ref.data.value;
  for (const args of [
    "db r1 parent",
    "local.test stale parent",
    "local.test r1 root",
    "memory.auto r1 parent",
  ])
    await send("promote " + args);
  parent.granted.delete("write");
  await send("promote local.test r1 parent");
  assert.equal(parent.ref.data.value, before);
  parent.granted.add("write");
  await send("promote local.test r1 parent");
  assert.equal(JSON.parse(parent.ref.data.value)[0].source, "shared manually");
});
