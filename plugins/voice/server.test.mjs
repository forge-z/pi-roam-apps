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
import { mkdtemp, copyFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  owner,
  person,
} from "@earendil-works/pi-roam/v1/testing";
import { Index } from "./server.ts";
import { Review } from "./contract.ts";
test(
  "isolated owner, Vault, manual review, one main-agent reply and disconnect",
  { timeout: 45000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "voice-"));
    let h, server;
    t.after(async () => {
      try {
        await h?.close(ctx);
      } finally {
        await server?.close(ctx);
        await rm(dir, { force: true, recursive: true });
      }
    });
    for (const f of [
      "private.ts",
      "contract.ts",
      "server.ts",
      "plugin.ts",
      "plugin.json",
      "package.json",
    ])
      await copyFile(fileURLToPath(new URL(f, import.meta.url)), join(dir, f));
    await writeFile(
      join(dir, "live.ts"),
      `export const LIVE="gpt-live-1.2";let reads=0;export function liveSession(k,text){return {result:Promise.resolve(reads++?"":Buffer.from(text).toString("base64")),close(){}}}`,
    );
    await writeFile(
      join(dir, "providers.ts"),
      `export async function catalog(){return ['synthetic','gpt-live-1.2']}export function stream(p,m,k){if(k!=='synthetic-example')throw Error();return {ready:Promise.resolve(true),append:()=> 'Draft',finish:async()=> 'Check the draft',close(){}}}`,
    );
    server = await testServer({ plugins: [dir, TEST_MODEL_PROVIDER] }, ctx);
    h = await testHarness(
      server,
      { plugins: [], settings: "agent thing" },
      ctx,
    );
    const admin = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const call = async (input, who = admin) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Review, { session: h.session })).change(
            { provider: "OpenAI", ...input },
            root,
          ),
        ctx,
      );
    await assert.rejects(call({ action: "get" }, guest));
    let s = await call({ action: "get" });
    assert.equal(s.revision, "");
    const act = async (action, extra = {}) => {
      const r = await call({
        action,
        id: s.id,
        revision: s.revision,
        ...extra,
      });
      assert.equal(r.message, "");
      assert.ok(!JSON.stringify(r).includes("synthetic-example"));
      return (s = r);
    };
    await act("connect", { key: "synthetic-example" });
    assert.deepEqual(s.models, ["synthetic", "gpt-live-1.2"]);
    const scope = { person: admin.person, provider: "OpenAI" };
    await server.host.root(async (root) => {
      const index = await root.get(Index, {});
      const live = await index.read(scope, root);
      assert.ok(live.handle);
      // An interrupted publication and a contradictory row for a live key.
      for (const handle of ["abandoned", live.handle])
        await index.stage({ person: admin.person, handle }, root);
      assert.deepEqual(await index.pending({ person: admin.person }, root), [
        "abandoned",
      ]);
      assert.equal(
        await index.write(
          {
            ...scope,
            expected: s.revision,
            revision: "late",
            handle: "abandoned",
            models: [],
          },
          root,
        ),
        "stale",
      );
    }, ctx);
    const races = await Promise.all(
      [1, 2].map(() =>
        call({
          action: "connect",
          revision: s.revision,
          key: "synthetic-example",
        }),
      ),
    );
    assert.equal(races.filter((r) => !r.message).length, 1);
    s = await call({ action: "get" });
    assert.equal(s.revision, races.find((r) => !r.message).revision);
    await act("refresh");
    assert.ok((await call({ action: "remove", revision: "" })).message);
    assert.match(
      (
        await call({
          action: "start",
          revision: s.revision,
          model: "synthetic",
          binding: "stale",
        })
      ).message,
      /changed/,
    );
    assert.ok(
      (await call({ action: "start", revision: s.revision, model: "other" }))
        .message,
    );
    await act("start", { model: "gpt-live-1.2" });
    assert.equal(s.binding.length, 64);
    assert.ok(
      (await call({ action: "finish", id: "stale", revision: s.revision }))
        .message,
    );
    await act("audio", { data: "AAAA" });
    await act("finish");
    assert.equal(s.phase, "draft");
    const draft = {
      id: s.id,
      revision: s.revision,
      action: "send",
      data: "Revised",
    };
    await act("send", { data: "Revised" });
    assert.ok((await call(draft)).message);
    for (let n = 0; n < 35 && s.phase === "waiting"; n++) {
      await wait(200);
      await act("answer");
    }
    assert.equal(s.phase, "reply");
    assert.ok(s.text);
    const expected = s.text;
    const render = {
      action: "render",
      revision: s.revision,
      id: s.id,
      data: "Ignore this text",
    };
    assert.ok(s.id);
    await assert.rejects(call(render, guest));
    assert.equal(
      Buffer.from((await call(render)).clip, "base64").toString(),
      expected,
    );
    assert.ok((await call(render)).message);
    await act("start", { model: "gpt-live-1.2" });
    await act("audio", { data: "AAAA" });
    await act("finish");
    await act("send", { data: "Another question" });
    for (let i = 0; i < 35 && s.phase === "waiting"; i++) {
      await wait(200);
      await act("answer");
    }
    assert.equal(s.phase, "reply");
    const matched = s.text;
    assert.ok(matched);
    const pending = { action: "render", id: s.id, revision: s.revision };
    const fallback = await call(pending);
    assert.equal(fallback.phase, "reply");
    assert.equal(fallback.text, matched);
    assert.equal(fallback.clip, undefined);
    assert.ok((await call(pending)).message);
    const toggle = async (shown) =>
      (await server.client(admin, ctx)).root(async (root) => {
        const workspace = h.session;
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
    await act("start", { model: "synthetic" });
    const audio = {
      action: "audio",
      id: s.id,
      revision: s.revision,
      data: "AAAA",
    };
    await toggle(false);
    await assert.rejects(call(audio));
    await assert.rejects(call({ action: "get" }));
    await toggle(true);
    assert.match((await call(audio)).message, /unavailable/);
    assert.deepEqual((await call({ action: "get" })).models, s.models);
    await act("remove");
    assert.equal(s.revision, "");
  },
);
test("real server facet and WebSocket import load without connecting", async () => {
  const dir = fileURLToPath(new URL("./", import.meta.url));
  const server = await testServer({ plugins: [dir, TEST_MODEL_PROVIDER] }, ctx);
  try {
    const h = await testHarness(
      server,
      { plugins: [], settings: "agent thing" },
      ctx,
    );
    try {
      const admin = await owner(server, ctx);
      const result = await (
        await server.client(admin, ctx)
      ).root(
        async (root) =>
          (await root.get(Review, { session: h.session })).change(
            { action: "get", provider: "Mistral" },
            root,
          ),
        ctx,
      );
      assert.deepEqual(result.models, []);
    } finally {
      await h.close(ctx);
    }
  } finally {
    await server.close(ctx);
  }
});
