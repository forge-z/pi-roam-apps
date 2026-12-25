import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { keygen, pack, verify } from "../plugins/backups/kit.ts";
import { sources } from "../plugins/backups/sources.ts";
import { openAgenda } from "../plugins/scheduler/core.ts";
import { store } from "../plugins/proactive/store.ts";
import { journal } from "../plugins/telegram/service.ts";
test("staged files reopen with Scheduler, Proactive and Telegram without external connections", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "addons-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "server"),
    key = join(dir, "key"),
    archive = join(dir, "copy"),
    stage = join(dir, "stage");
  for (const name of ["forge-scheduler", "forge-proactive", "forge-telegram"])
    mkdirSync(join(root, name), { recursive: true, mode: 0o700 });
  const a = openAgenda(join(root, sources.scheduler)),
    now = Date.now();
  a.handle(
    {
      scope: "sample",
      op: "command",
      request: 10,
      text: "/agenda em 5m Example",
    },
    now,
  );
  a.close();
  const p = store(join(root, sources.proactive));
  const item = { paused: true, tasks: false };
  p.put("session", "owner", item);
  p.close();
  const cfg = {
    session: "session",
    person: "owner",
    user: "sample",
    secret: "pi_telegram_fixture",
  };
  writeFileSync(join(root, sources.telegram), JSON.stringify([cfg]), {
    mode: 0o600,
  });
  const state = async (r) =>
    journal(join(r, "forge-telegram"), { ...cfg, token: "12345:fixture" });
  await (await state(root)).save({ offset: 7, since: 2 });
  keygen(key);
  pack(root, key, archive);
  verify(archive, key, stage);
  const restored = openAgenda(join(stage, sources.scheduler));
  t.after(() => restored.close());
  assert.match(
    restored.handle({ scope: "sample", op: "claim" }, now + 300000).text,
    /Example/,
  );
  const reviews = store(join(stage, sources.proactive));
  t.after(() => reviews.close());
  assert.deepEqual(reviews.get("session", "owner"), item);
  assert.equal((await (await state(stage)).read()).offset, 7);
});
