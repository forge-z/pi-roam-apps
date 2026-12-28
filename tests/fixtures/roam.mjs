import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  builtInPlugin,
  owner,
  TEST_MODEL_PROVIDER,
  testHarness,
  testServer,
  thingsStore,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";

const catalog = new URL("../../plugins/", import.meta.url);
export const plugin = (name) => fileURLToPath(new URL(name, catalog));
export const mockTools = new URL("./mock-tools/", import.meta.url);

// One server per test. Unwind workers and any test-specific resources before it.
export async function roam(t, names, { model = true } = {}) {
  const plugins = names.map(plugin);
  const server = await testServer(
    { plugins: model ? [...plugins, TEST_MODEL_PROVIDER] : plugins },
    ctx,
  );
  const cleanup = new AsyncDisposableStack();
  t.after(() => cleanup.disposeAsync());
  cleanup.defer(() => server.close(ctx));
  const admin = await owner(server, ctx);
  const store = await thingsStore(server.host, ctx);
  const by = { kind: "person", person: admin.person };
  const make = (kind, workspace, input) =>
    store.makeWorkspace(
      { kind: kind.name, workspace, name: "Example", input, by },
      ctx,
    );
  const project = () => make(Project, store.pi, { folder: server.home });
  const session = (
    workspace = store.pi,
    input = { model: null, location: null, shared: false },
  ) => make(SessionWorkspace, workspace, input);
  const move = (workspace, to) =>
    store.moveWorkspace({ parent: store.pi, workspace, to }, ctx);
  async function chat(options) {
    const h = await testHarness(server, { plugins, ...options }, ctx);
    cleanup.defer(() => h.close(ctx));
    return h;
  }
  return {
    server,
    admin,
    store,
    by,
    plugins,
    project,
    session,
    move,
    chat,
    cleanup,
  };
}

export async function toolChat(t, names) {
  const { server, admin, store, plugins, chat } = await roam(t, names);
  const h = await chat({
    plugins: [...plugins, builtInPlugin("environments")],
    settings: "agent thing",
  });
  const client = await server.client(admin, ctx);
  return { server, admin, store, h, client };
}

// Exercise the owner's UI path, distinct from direct store setup above.
export async function ownerProject(root, server, pi) {
  const global = await root.get(Workspace, { workspace: pi });
  const { workspace: project } = await global.makeWorkspace(
    { kind: Project.name, name: "Sample", input: { folder: server.home } },
    root,
  );
  const move = (h) =>
    global.moveWorkspace({ workspace: h.workspace, to: project }, root);
  return { global, project, move };
}

export async function runTool(
  h,
  code,
  prompt,
  { idle = false, reply = "Done" } = {},
) {
  h.respond([
    fauxAssistantMessage([fauxToolCall("codemode", { code })], {
      stopReason: "toolUse",
    }),
    fauxAssistantMessage([fauxText(reply)]),
  ]);
  assert.equal((await h.ask(prompt, ctx)).status, "done");
  if (idle) {
    const { active } = await h.harness(ctx);
    await until(active, (busy) => !busy, within("idle worker", ctx));
  }
  const result = h.results().at(-1);
  assert.equal(result.isError, false, result.text);
  return result.text;
}

export const present = (r) => r.available && r.letIn && !r.hidden && !r.blocked;
export const lookup = (root, workspace, kind) =>
  root.get(ThingsList, { workspace, kind, from: "" });

// Without a row predicate the seed must be unique.
export async function seed(root, workspace, kind, matches) {
  const list = await lookup(root, workspace, kind);
  const { rows } = await until(
    list.list,
    (v) => (matches ? v.rows.some(matches) : v?.rows.length === 1),
    within(kind, root),
  );
  return (matches ? rows.find(matches) : rows[0]).thing;
}

// Immediate snapshot, not a wait that might mask stale access.
export async function shown(root, list) {
  const watch = await list.list.watch(root);
  try {
    return watch.value.rows.some(present);
  } finally {
    await watch.stop();
  }
}

export async function show(root, workspace, thing, shown) {
  const place = await root.get(Workspace, { workspace });
  await place.hideThing({ thing, shown }, root);
}

export async function gateSwitches({ server, store }, session, gates) {
  await server.host.root(async (root) => {
    for (const gate of gates) await seed(root, session, gate.name, present);
  }, ctx);
  const seeds = await store.placesIn(store.pi, ctx);
  return (root, workspace, kind, on) =>
    show(root, workspace, seeds.find((r) => r.kind === kind.name).thing, on);
}
