import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { preflight, sources, policy } from "./sources.ts";
import { keygen, pack, verify } from "./kit.ts";
const state = "forge-telegram/12345.state.json";
const privateWrite = (file, s) => writeFileSync(file, s, { mode: 0o600 });
const script = fileURLToPath(new URL("./offline.mjs", import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "addon-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, "server"),
    key = join(dir, "secret"),
    archive = join(dir, "copy"),
    stage = join(dir, "staging");
  const path = (n) => join(root, n);
  for (const n of Object.values(sources))
    mkdirSync(dirname(path(n)), { recursive: true, mode: 0o700 });
  for (const [name, tables] of [
    [sources.scheduler, ["reminders", "history", "reports", "receipts"]],
    [sources.proactive, ["reviews"]],
  ]) {
    const db = new DatabaseSync(path(name));
    for (const table of tables)
      db.exec(
        `CREATE TABLE ${table}(body TEXT); INSERT INTO ${table} VALUES ('synthetic content');`,
      );
    db.close();
  }
  privateWrite(
    path(sources.telegram),
    JSON.stringify([
      {
        person: "sample",
        user: "fixture",
        session: "test",
        secret: "mock-reference",
      },
    ]),
  );
  privateWrite(
    path(policy),
    JSON.stringify({ person: "sample", user: "fixture" }),
  );
  privateWrite(
    path(state),
    JSON.stringify({ binding: "test", offset: 2, since: 1 }),
  );
  privateWrite(path("forge-telegram/ignored.txt"), "not included");
  keygen(key);
  return {
    root,
    key,
    archive,
    stage,
    path,
    create: () => pack(root, key, archive),
    extract: () => verify(archive, key, stage),
  };
}
test("encrypted round trip; allowlisted files only, private modes, no overwrites", (t) => {
  const f = fixture(t);
  const { root, key, archive, stage } = f;
  assert.deepEqual(preflight(root), {
    scheduler: "present",
    proactive: "present",
    telegram: "present",
  });
  f.create();
  verify(archive, key);
  f.extract();
  const data = readFileSync(archive);
  for (const word of ["synthetic content", "mock-reference", "bots.json"])
    assert.ok(!data.includes(word));
  assert.equal(statSync(archive).mode & 0o777, 0o600);
  assert.equal(statSync(stage).mode & 0o777, 0o700);
  for (const n of [...Object.values(sources), state, policy]) {
    assert.deepEqual(readFileSync(join(stage, n)), readFileSync(f.path(n)));
    assert.equal(statSync(join(stage, n)).mode & 0o777, 0o600);
  }
  assert.equal(readdirSync(join(stage, "forge-telegram")).length, 3);
  assert.throws(() => keygen(key));
  assert.throws(f.create);
  assert.throws(f.extract);
  assert.deepEqual(readFileSync(archive), data);
});
test("wrong key, tampering and truncation never extract", (t) => {
  const f = fixture(t);
  f.create();
  const key = f.key + "2";
  keygen(key);
  assert.throws(() => verify(f.archive, key, f.stage));
  const bytes = readFileSync(f.archive);
  for (const index of [0, 12, 80, bytes.length - 1]) {
    const changed = Buffer.from(bytes);
    changed[index] ^= 1;
    privateWrite(f.archive, changed);
    assert.throws(f.extract);
  }
  privateWrite(f.archive, bytes.subarray(0, -1));
  assert.throws(f.extract);
  assert.ok(!existsSync(f.stage));
});
test("refuse unsafe files, writable source directories, aliases and linked outputs", (t) => {
  const f = fixture(t),
    p = f.path(sources.telegram);
  chmodSync(p, 0o644);
  assert.equal(preflight(f.root).telegram, "blocked");
  assert.throws(f.create);
  chmodSync(p, 0o600);
  chmodSync(dirname(p), 0o777);
  assert.throws(f.create);
  chmodSync(dirname(p), 0o700);
  linkSync(p, p + "2");
  assert.throws(f.create);
  rmSync(p);
  symlinkSync(p + "2", p);
  assert.throws(f.create);
  rmSync(p);
  privateWrite(p, "[]");
  symlinkSync(f.key, f.archive);
  assert.throws(f.create);
  assert.throws(() => pack(f.root, f.key, p + "3"));
});
test("missing primary inputs, bad JSON, pending Telegram turn and unsafe key fail closed", (t) => {
  const f = fixture(t);
  chmodSync(f.key, 0o644);
  assert.throws(f.create);
  chmodSync(f.key, 0o600);
  privateWrite(
    f.path(state),
    JSON.stringify({ binding: "sample", offset: 2, since: 1, pending: {} }),
  );
  assert.throws(f.create);
  rmSync(f.path(state));
  privateWrite(f.path(policy), "bad");
  assert.throws(f.create);
  rmSync(f.path(policy));
  rmSync(f.path(sources.proactive));
  assert.equal(preflight(f.root).proactive, "missing");
  assert.throws(f.create);
  assert.ok(!existsSync(f.archive));
});
test("refuse database sidecars, WAL mode, corrupt or swapped DB", (t) => {
  const f = fixture(t);
  const db = f.path(sources.scheduler);
  for (const ext of ["-wal", "-shm", "-journal"]) {
    privateWrite(db + ext, "");
    assert.throws(f.create);
    rmSync(db + ext);
  }
  const bytes = readFileSync(db);
  bytes[18] = 2;
  privateWrite(db, bytes);
  assert.throws(f.create);
  privateWrite(db, readFileSync(f.path(sources.proactive)));
  assert.throws(f.create);
  privateWrite(db, "not sqlite");
  assert.throws(f.create);
  assert.ok(!existsSync(f.archive));
});
test("CLI requires explicit stopped mode and returns no paths or content", (t) => {
  const f = fixture(t);
  const call = (...args) =>
    spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  const args = [f.root, f.key, f.archive];
  assert.notEqual(call("pack", ...args).status, 0);
  assert.equal(call("pack-stopped", ...args).status, 0);
  assert.equal(call("verify", f.archive, f.key).status, 0);
  assert.equal(call("extract", f.archive, f.key, f.stage).status, 0);
  const failed = call("verify", f.archive, f.stage);
  assert.notEqual(failed.status, 0);
  assert.ok(!failed.stderr.includes(f.stage));
  assert.doesNotMatch(failed.stderr, /synthetic|mock-reference/);
});
