import { Availability } from "./plugin.ts";
import {
  ThingsList,
  until,
  Workspace,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { channel } from "node:diagnostics_channel";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  testServer,
  owner,
  person,
  thingsStore,
  TEST_PLACES,
  Place,
} from "@earendil-works/pi-roam/v1/testing";
import { Review } from "./contract.ts";

test(
  "native web-only chat: nested project defaults, moves, cut inheritance, private checks and background observation",
  { timeout: 35000 },
  async (t) => {
    const server = await testServer(
      { plugins: [fileURLToPath(new URL("./", import.meta.url)), TEST_PLACES] },
      ctx,
    );
    t.after(() => server.close(ctx));
    const store = await thingsStore(server.host, ctx),
      admin = await owner(server, ctx);
    const make = (kind, workspace, name, input) =>
      store.makeWorkspace(
        {
          workspace,
          kind: kind.name,
          name,
          input,
          by: { kind: "person", person: admin.person },
        },
        ctx,
      );
    const project = await make(Project, store.pi, "Demo", {
      folder: process.cwd(),
      model: null,
    });
    const team = await make(Place, project, "Nested", {});
    const chat = (parent) =>
      make(SessionWorkspace, parent, "Example", {
        model: null,
        location: null,
        shared: false,
      });
    const a = await chat(team),
      b = await chat(project),
      c = await chat(store.pi),
      never = await chat(team);
    const client = await server.client(admin, ctx);
    const call = (session, action = "get", s, extra = {}) =>
      client.root(
        async (root) =>
          (await root.get(Review, { session })).change(
            {
              action,
              ...(s
                ? { revision: s.revision, expected: s.settings.version }
                : action === "enable"
                  ? { revision: 0 }
                  : {}),
              ...extra,
            },
            root,
          ),
        ctx,
      );
    const change = (id, s, source, mode, index) =>
      call(id, index === undefined ? "chat" : "place", s, {
        source,
        mode,
        ...(index === undefined ? {} : { index }),
      });
    let seen = [],
      pairing = 0,
      goals = 0;
    const { promise, resolve } = Promise.withResolvers();
    for (const [name, offer] of [
      ["forge.proactive.telegram.v1", () => pairing++],
      [
        "forge.goals.attention.v1",
        (q) =>
          q.offers.push(async () => {
            goals++;
            return null;
          }),
      ],
      [
        "forge.tasks.attention.v1",
        (q) =>
          q.offers.push(async (id) => {
            seen.push(id);
            if (id === c) resolve();
            return null;
          }),
      ],
    ]) {
      const bus = channel(name);
      bus.subscribe(offer);
      t.after(() => bus.unsubscribe(offer));
    }
    await assert.rejects(call(project));
    let x = await call(a, "enable"),
      y = await call(b, "enable");
    await call(c, "enable");
    assert.deepEqual(
      x.settings.rows[0].levels.map((l) => l.label),
      ["Global", "Project · Demo", "Workspace · Nested", "This chat"],
    );
    assert.ok(!JSON.stringify(x.settings).includes(project));
    assert.match((await change(a, x, "returns", "on", 1)).message, /Refresh/);
    assert.match((await change(a, x, "tasks", "on", 8)).message, /Refresh/);
    x = await change(a, x, "tasks", "on", 0);
    assert.equal(x.tasks, true);
    assert.equal(x.alerts, false);
    assert.deepEqual(seen, [a]);
    const toggle = async (shown) =>
      (await server.client(admin, ctx)).root(async (root) => {
        const workspace = project;
        const marker = await root.get(ThingsList, {
          workspace,
          kind: Availability.name,
          from: "",
        });
        const { rows } = await until(
          marker.list,
          (v) => v.rows.length > 0,
          root,
        );
        await withTicks(
          await root.get(Workspace, { workspace }),
          "hide",
        ).hideThing({ thing: rows[0].thing, shown }, root);
      }, ctx);
    await toggle(false);
    await assert.rejects(call(a));
    await assert.rejects(call(b));
    await assert.rejects(call(await chat(team)));
    seen = [];
    channel("forge.scheduler.maintenance.v1").publish(null);
    await promise;
    assert.deepEqual(seen, [c]);
    assert.equal((await call(c)).tasks, true);
    await toggle(true);
    assert.ok(!seen.includes(never));
    assert.equal((await call(never)).enabled, false);
    assert.match((await change(b, y, "goals", "on", 1)).message, /Refresh/);
    x = await change(a, x, "goals", "on", 1);
    x = await change(a, x, "tasks", "off", 2);
    assert.equal(x.tasks, false);
    assert.equal(x.goals, true);
    y = await call(b);
    assert.equal(y.tasks, true);
    assert.equal(y.goals, true);
    assert.equal((await call(c)).goals, false);
    x = await change(a, x, "tasks", "on");
    assert.equal(x.tasks, true);
    x = await change(a, x, "tasks", "default");
    assert.equal(x.tasks, false);
    await store.moveWorkspace(
      { parent: project, workspace: team, to: store.pi },
      ctx,
    );
    x = await change(a, x, "goals", "on", 1);
    assert.match(x.message, /Refresh/);
    assert.equal(x.goals, false);
    assert.equal(x.tasks, false);
    await store.setDefaults({ workspace: team, showsThings: false }, ctx);
    assert.match((await change(a, x, "tasks", "on", 0)).message, /Refresh/);
    x = await call(a);
    assert.equal(x.settings.rows[0].levels.length, 2);
    x = await change(a, x, "tasks", "default", 0);
    assert.equal(x.tasks, false);
    // Move while the effective choices stay identical: the revision alone
    // cannot detect that the editor now addresses a different scope.
    const earlier = await change(a, x, "tasks", "off");
    await store.moveWorkspace(
      { parent: team, workspace: a, to: store.pi },
      ctx,
    );
    const moved = await change(a, earlier, "goals", "on", 0);
    assert.match(moved.message, /Refresh/);
    assert.equal(moved.goals, false);
    assert.equal(moved.revision, earlier.revision);
    const before = goals;
    await person(server, { name: "Reader", in: [b] }, ctx);
    await assert.rejects(call(b));
    assert.equal(goals, before);
    assert.equal(pairing, 0);
  },
);
