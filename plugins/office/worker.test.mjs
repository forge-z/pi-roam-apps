import { Desk } from "./contract.ts";
import { executable, version } from "./engine.ts";
import { builtInPlugin } from "@earendil-works/pi-roam/v1/testing";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  testServer,
  owner,
  person,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";
test(
  "private Office panel, guest denial, stale control, worker boundary and optional handback",
  { timeout: 80000 },
  async (t) => {
    const root = fileURLToPath(new URL("./", import.meta.url));
    const server = await testServer(
      { plugins: [root, TEST_MODEL_PROVIDER] },
      ctx,
    );
    const prev = process.env.HOME;
    process.env.HOME = server.home;
    t.after(() => {
      process.env.HOME = prev;
    });
    if (process.env.OFFICE_WORKER_TEST) {
      const fs = await import("node:fs/promises");
      const dest = server.home + "/.cache/forge-office/" + version;
      await fs.mkdir(dest, { recursive: true });
      await fs.copyFile(executable, dest + "/officecli");
      if (process.env.OFFICE_VISUAL_TEST)
        await fs.symlink(
          prev + "/.cache/forge-browser",
          server.home + "/.cache/forge-browser",
          "dir",
        );
    }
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
    const actor = await owner(server, ctx),
      guest = await person(server, { name: "Guest" }, ctx);
    const panel = async (input, who = actor) =>
      (await server.client(who, ctx)).root(
        async (root) =>
          (await root.get(Desk, { session: h.session })).panel(input, root),
        ctx,
      );
    await assert.rejects(panel({ action: "list" }, guest));
    await assert.rejects(panel({ action: "grid" }, guest));
    const start = await panel({ action: "list" });
    assert.equal(start.taken, false);
    const take = await panel({ action: "take", revision: start.revision });
    assert.equal(take.taken, true);
    assert.equal(
      (await panel({ action: "release", revision: start.revision })).taken,
      true,
    );
    const ask = async (req) => {
      const code = `return await tools.forge__office__tools__document(${JSON.stringify(req)})`;
      h.respond([
        fauxAssistantMessage([fauxToolCall("codemode", { code })], {
          stopReason: "toolUse",
        }),
        fauxAssistantMessage([fauxText("OK")]),
      ]);
      await h.ask("Synthetic only", ctx);
      return h.results().at(-1).text;
    };
    const create = {
      action: "create",
      format: "xlsx",
      changes: [{ target: "/Sheet1/A1", value: "Example" }],
    };
    assert.match(await ask(create), /Human control/);
    assert.equal(
      (await panel({ action: "release", revision: take.revision })).taken,
      false,
    );
    if (process.env.OFFICE_WORKER_TEST) {
      assert.match(await ask({ action: "status", format: "xlsx" }), /ready/);
      assert.match(await ask(create), /Validated copy/);
      const list = await panel({ action: "list" });
      assert.ok(list.files.includes(list.active));
      const manual = await panel({ action: "take", revision: list.revision });
      const field = await panel({
        action: "field",
        revision: manual.revision,
        target: "/Sheet1/A1",
      });
      assert.equal(field.field, "Example");
      const table = await panel({ action: "grid", revision: manual.revision });
      assert.equal(table.revision, manual.revision);
      assert.equal(table.grid.sheets[0], "Sheet1");
      assert.equal(table.grid.cells[0].value, "Example");
      if (process.env.OFFICE_VISUAL_TEST) {
        const image = await panel({
          action: "visual",
          revision: manual.revision,
          page: 1,
        });
        assert.equal(image.image?.mimeType, "image/png");
        assert.equal(image.pages, 1);
        assert.equal(image.revision, manual.revision);
        assert.match(
          await ask({
            action: "inspect",
            file: manual.active,
            format: "xlsx",
            view: "visual",
          }),
          /Human control/,
        );
      }
      const original = await panel({
        action: "download",
        revision: manual.revision,
      });
      const imported = await panel({
        action: "upload",
        file: "valid.xlsx",
        upload: original.download,
        revision: manual.revision,
      });
      assert.equal(imported.status, "Added to session");
      assert.match(imported.content, /Example/);
      const reopened = await panel({
        action: "open",
        file: manual.active,
        revision: imported.revision,
      });
      manual.revision = reopened.revision;
      assert.match(reopened.content, /Example/);
      const saved = await panel({
        action: "save",
        revision: manual.revision,
        request: {
          action: "edit",
          file: manual.active,
          format: "xlsx",
          changes: [{ target: "/Sheet1/A1", value: "Revised" }],
        },
      });
      assert.equal(saved.status, "Validated copy");
      assert.notEqual(saved.active, manual.active);
      for (const action of [
        "open",
        "visual",
        "grid",
        "field",
        "save",
        "download",
      ]) {
        const stale = await panel({
          action,
          revision: manual.revision,
          file: manual.active,
          target: "/Sheet1/A1",
          request: create,
        });
        assert.equal(stale.active, saved.active);
        assert.equal(stale.revision, saved.revision);
        for (const key of ["content", "field", "image", "grid", "download"])
          assert.equal(stale[key], undefined);
      }
      const download = await panel({
        action: "download",
        revision: saved.revision,
      });
      assert.equal(download.download[0], 80);
      const handback = await panel({
        action: "release",
        revision: saved.revision,
      });
      assert.equal(handback.active, saved.active);
      const edit = { ...create, action: "edit", file: saved.active };
      assert.match(await ask(edit), /current revision/);
      assert.match(
        await ask({ ...edit, revision: saved.revision }),
        /current revision/,
      );
      if (process.env.OFFICE_VISUAL_TEST) {
        const code = `const r=await tools.forge__office__tools__document(${JSON.stringify({ action: "inspect", file: handback.active, format: "xlsx", view: "visual", page: 1 })});return [r.status,r.image?.mimeType]`;
        h.respond([
          fauxAssistantMessage([fauxToolCall("codemode", { code })], {
            stopReason: "toolUse",
          }),
          fauxAssistantMessage([fauxText("OK")]),
        ]);
        await h.ask("Inspect visual preview", ctx);
        assert.match(h.results().at(-1).text, /image\/png/);
      }
      assert.match(
        await ask({
          action: "inspect",
          format: "xlsx",
          file: handback.active,
          view: "text",
        }),
        /Revised/,
      );
      const inspected = await ask({
        action: "inspect",
        format: "xlsx",
        file: manual.active,
        view: "text",
      });
      assert.match(inspected, /Example/);
      const current = await panel({ action: "list" });
      assert.ok(inspected.includes(current.revision));
      assert.match(
        await ask({
          ...edit,
          file: manual.active,
          revision: current.revision,
          changes: [{ target: "/Sheet1/A1", value: "Worker copy" }],
        }),
        /Validated copy/,
      );
    }
  },
);
