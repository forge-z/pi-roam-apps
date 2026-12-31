import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  BACKGROUND_CONTEXT as ctx,
  ThingsList,
  until,
  Workspace,
} from "@earendil-works/pi-roam/v1";
import {
  owner,
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import { Availability } from "./contract.ts";

const root = fileURLToPath(new URL("./", import.meta.url));
test(
  "native citation tools need a live book and Memory access, not automatic capture",
  { timeout: 58000 },
  async (t) => {
    const server = await testServer(
      { plugins: [root, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let chat;
    t.after(async () => {
      try {
        await chat?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    chat = await testHarness(
      server,
      { plugins: [root], settings: "agent thing" },
      ctx,
    );
    async function tool(code) {
      chat.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("Done.")]),
      ]);
      await chat.ask("Check synthetic notes.", ctx);
      const text = chat.results().at(-1).text;
      return JSON.parse(text.slice(text.indexOf("{")));
    }
    const { book } = await tool(`
    const {book} = await tools.forge__memory__book__make({name:'Sample'});
    await tools.forge__memory__book__remember({book,key:'demo',text:'Sample notebook',source:'Synthetic label',expected:''});
    return {book};
  `);
    const held = await chat.held(
      book,
      (h) => h.granted.has("read"),
      within("book", ctx),
    );
    await until(
      held.ref.data,
      (v) => v.includes("Sample notebook"),
      within("note", ctx),
    );
    const { hits } = await tool(
      `return await tools.forge__memory__book__search({book:'${book}',query:'sample',kind:'manual'})`,
    );
    assert.equal(hits.length, 1);
    const { citation, revision } = hits[0];
    assert.equal(hits[0].source, undefined);
    const check = () =>
      tool(
        `return await tools.forge__memory__book__resolve({book:'${book}',citation:'${citation}'})`,
      );
    const current = await check();
    assert.equal(current.status, "current");
    assert.equal(
      current.hit.text.slice(current.hit.start, current.hit.end),
      "Sample",
    );
    await tool(
      `return await tools.forge__memory__book__remember({book:'${book}',key:'demo',text:'Replacement',source:'Synthetic label',expected:'${revision}'})`,
    );
    await until(
      held.ref.data,
      (v) => v.includes("Replacement"),
      within("edit", ctx),
    );
    assert.deepEqual(await check(), { status: "stale" });
    const client = await server.client(await owner(server, ctx), ctx);
    await client.root(async (c) => {
      const workspace = chat.workspace;
      const markers = await c.get(ThingsList, {
        workspace,
        kind: Availability.name,
        from: "",
      });
      const { rows } = await until(
        markers.list,
        (v) => v.rows.length > 0,
        within("marker", c),
      );
      const place = await c.get(Workspace, { workspace });
      await place.hideThing({ thing: rows[0].thing, shown: false }, c);
      await until(held.ref.data, (v) => v === "[]", within("opt-out", ctx));
      const tools = await tool(
        `return {search:'forge__memory__book__search' in tools,resolve:'forge__memory__book__resolve' in tools}`,
      );
      assert.deepEqual(tools, { search: false, resolve: false });
      await place.hideThing({ thing: rows[0].thing, shown: true }, c);
      await until(
        held.ref.data,
        (v) => v.includes("Replacement"),
        within("restored", ctx),
      );
      assert.deepEqual(await check(), { status: "stale" });
    }, ctx);
  },
);
