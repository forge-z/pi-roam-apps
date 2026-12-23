import { builtInPlugin } from "@earendil-works/pi-roam/v1/testing";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
test(
  "native tool refuses a path outside session attachments",
  { timeout: 45000 },
  async (t) => {
    const root = fileURLToPath(new URL("./", import.meta.url));
    const server = await testServer(
      { plugins: [root, TEST_MODEL_PROVIDER] },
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
    h = await testHarness(
      server,
      {
        plugins: [root, builtInPlugin("environments")],
        settings: "agent thing",
      },
      ctx,
    );
    const setup = `return await tools.forge__office__tools__make({})`;
    h.respond([
      fauxAssistantMessage([fauxToolCall("codemode", { code: setup })], {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage([fauxText("OK")]),
    ]);
    await h.ask("Enable test", ctx);
    assert.match(h.results().at(-1).text, /in-effect|already/);
    const code = `return await tools.forge__office__tools__document({action:'inspect',format:'xlsx',file:'../sample.xlsx'})`;
    h.respond([
      fauxAssistantMessage([fauxToolCall("codemode", { code })], {
        stopReason: "toolUse",
      }),
      fauxAssistantMessage([fauxText("OK")]),
    ]);
    await h.ask("Check attachment boundary", ctx);
    assert.match(h.results().at(-1).text, /No verified output/);
    if (process.env.OFFICE_WORKER_TEST) {
      for (const req of [
        { action: "status", format: "xlsx" },
        {
          action: "create",
          format: "xlsx",
          changes: [{ target: "/Sheet1/A1", value: "Test" }],
        },
      ]) {
        const code = `return await tools.forge__office__tools__document(${JSON.stringify(req)})`;
        h.respond([
          fauxAssistantMessage([fauxToolCall("codemode", { code })], {
            stopReason: "toolUse",
          }),
          fauxAssistantMessage([fauxText("OK")]),
        ]);
        await h.ask("Synthetic only", ctx);
        assert.match(h.results().at(-1).text, /ready|Validated copy/);
      }
    }
  },
);
