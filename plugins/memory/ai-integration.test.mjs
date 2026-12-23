import { channel } from "node:diagnostics_channel";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, until } from "@earendil-works/pi-roam/v1";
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
const ROOT = fileURLToPath(new URL("./", import.meta.url));
test(
  "Pi Roam: explicit opt-in, post-turn classification and recall in a local book",
  { timeout: 35000 },
  async (t) => {
    const server = await testServer(
      { plugins: [ROOT, TEST_MODEL_PROVIDER] },
      ctx,
    );
    let h;
    t.after(async () => {
      try {
        await h?.close(ctx);
      } finally {
        await server.close(ctx);
      }
    });
    h = await testHarness(server, { plugins: [ROOT] }, ctx);
    const principal = await owner(server, ctx);
    const reply = (text) => fauxAssistantMessage([fauxText(text)]);
    const code = `const {book}=await tools.forge__memory__book__make({name:'Testing'});await tools.forge__memory__book__remember({book,key:'memory.auto',text:'on:${principal.person}',source:'test',expected:''});return {book}`;
    h.respond([
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      }),
      reply("Created."),
    ]);
    await h.ask("Create a test notebook.", ctx);
    const msg = h.results()[0].text;
    const { book } = JSON.parse(msg.slice(msg.indexOf("{")));
    const held = await h.held(book, (t) => t.granted.has("write"), ctx);
    assert.equal(held.granted.has("review"), false);
    const bus = channel("forge.telegram.memory.v1");
    const offer = (q) => {
      if (q.person === principal.person && q.session === h.session)
        q.matches.push("123456:42");
    };
    const ambiguous = (q) => q.matches.push("654321:84");
    bus.subscribe(offer);
    try {
      h.respond([reply("OK.")]);
      await h.ask("Ativar memória do Telegram", ctx);
      assert.equal(
        JSON.parse(held.ref.data.value).find((n) => n.key === "memory.telegram")
          ?.text,
        "123456:42",
      );
      bus.subscribe(ambiguous);
      const pinned = held.ref.data.value;
      h.respond([reply("Unavailable.")]);
      await h.ask("Pi Memory: Telegram on", ctx);
      assert.equal(held.ref.data.value, pinned);
    } finally {
      bus.unsubscribe(ambiguous);
      bus.unsubscribe(offer);
    }
    h.respond([reply("OK.")]);
    await h.ask("Pi Memory: Telegram off", ctx);
    assert.ok(!held.ref.data.value.includes("memory.telegram"));
    h.respond([reply("OK.")]);
    await h.ask("Pi Memory: Telegram on", ctx);
    assert.ok(!held.ref.data.value.includes("memory.telegram"));
    h.respond([reply("OK.")]);
    await h.ask("Pi Memory: IA on", ctx);
    assert.ok(held.ref.data.value.includes("memory.ai"), held.ref.data.value);
    h.respond([reply("OK."), reply('{"category":"database"}')]);
    await h.ask(
      "Our projects always use PostgreSQL for persistent storage.",
      ctx,
    );
    await until(
      held.ref.data,
      (data) => data.includes("auto.database"),
      within("AI note", ctx),
    );
    assert.match(held.ref.data.value, /PostgreSQL/);
    h.respond([reply("Stopped.")]);
    await h.ask("Pi Memory: IA off", ctx);
    assert.ok(!held.ref.data.value.includes("memory.ai"));
    for (const prompt of [
      "Guarde que o painel usa um chat único",
      "Remember that o painel usa um chat único",
    ]) {
      h.respond([reply("OK.")]);
      await h.ask(prompt, ctx);
    }
    const episodes = JSON.parse(held.ref.data.value).filter((n) =>
      n.key.startsWith("episode."),
    );
    assert.deepEqual(
      episodes.map((n) => n.text),
      ["o painel usa um chat único"],
    );
  },
);
