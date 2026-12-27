import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createCipheriv, randomBytes } from "node:crypto";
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
import { preflight, sources, skills, policy } from "./sources.ts";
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
function addLibrary(f) {
  const file = f.path(skills);
  mkdirSync(dirname(file), { mode: 0o700 });
  const db = new DatabaseSync(file);
  try {
    db.exec(`CREATE TABLE drafts(owner TEXT NOT NULL,id TEXT NOT NULL,
      versions TEXT NOT NULL,PRIMARY KEY(owner,id))`);
    const insert = db.prepare("INSERT INTO drafts VALUES (?,?,?)");
    for (const owner of ["first", "second"]) {
      const history = [2, 1].map((revision) => ({
        revision,
        at: revision * 100,
        draft: {
          name: "fixture",
          description: "Synthetic example",
          triggers: "review example",
          body: `Private example ${owner} revision ${revision}`,
        },
      }));
      insert.run(owner, "same-id", JSON.stringify(history));
    }
  } finally {
    db.close();
  }
  return file;
}
test("encrypted round trip without Skills; allowlisted files only, private modes, no overwrites", (t) => {
  const f = fixture(t);
  const { root, key, archive, stage } = f;
  assert.deepEqual(preflight(root), {
    scheduler: "present",
    proactive: "present",
    telegram: "present",
    skills: "missing",
  });
  assert.deepEqual(f.create(), { skills: false });
  assert.deepEqual(verify(archive, key), { skills: false });
  assert.deepEqual(f.extract(), { skills: false });
  assert.ok(!existsSync(join(stage, dirname(skills))));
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
test("Telegram defaults round-trip without expanding settings or reading secret references", (t) => {
  const f = fixture(t);
  const account = { person: crypto.randomUUID(), user: "42" };
  const defaults = {
    ...account,
    menu: "complete",
    receipts: false,
    progress: true,
    quiet: { start: 21, end: 6, zone: "UTC" },
  };
  const bot = {
    ...account,
    session: crypto.randomUUID(),
    secret: "pi_telegram_fixture",
    progress: false,
    quiet: false,
  };
  const file = f.path(sources.telegram);
  for (const bad of [
    { bots: [bot] },
    { defaults: [defaults], bots: {} },
    { defaults: [defaults], bots: [{ ...bot, secret: undefined }] },
    { defaults: [defaults, defaults], bots: [] },
    { defaults: [{ ...defaults, memory: true }], bots: [bot] },
    { defaults: [{ ...defaults, receipts: "false" }], bots: [] },
    { defaults: [{ ...defaults, quiet: {} }], bots: [] },
  ]) {
    privateWrite(file, JSON.stringify(bad));
    assert.throws(f.create);
    assert.ok(!existsSync(f.archive));
  }
  const raw = JSON.stringify({ defaults: [defaults], bots: [bot] }, null, 2);
  privateWrite(file, raw);
  f.create();
  f.extract();
  assert.equal(readFileSync(join(f.stage, sources.telegram), "utf8"), raw);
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
for (const included of [false, true]) {
  test(`offline CLI reports Skills ${included ? "inclusion" : "omission"} without paths or contents`, (t) => {
    const f = fixture(t);
    if (included) addLibrary(f);
    const call = (...args) =>
      spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
    const args = [f.root, f.key, f.archive];
    assert.notEqual(call("pack", ...args).status, 0);
    for (const result of [
      call("pack-stopped", ...args),
      call("verify", f.archive, f.key),
      call("extract", f.archive, f.key, f.stage),
    ]) {
      assert.equal(result.status, 0);
      assert.match(
        result.stdout,
        included ? /Skills .*: included/ : /Skills .*: NOT included/,
      );
      const log = result.stdout + result.stderr;
      assert.ok(!log.includes(dirname(f.root)));
      assert.doesNotMatch(
        log,
        /Private example|sqlite|synthetic|mock-reference/i,
      );
    }
    const failed = call("verify", f.archive, f.stage);
    assert.notEqual(failed.status, 0);
    assert.ok(!failed.stderr.includes(f.stage));
    assert.doesNotMatch(failed.stderr, /synthetic|mock-reference/);
  });
}

test("populated Skills library: isolated private restore keeps owner boundaries and revisions", (t) => {
  const f = fixture(t);
  const file = addLibrary(f);
  const original = readFileSync(file);
  privateWrite(join(dirname(file), "ignored.txt"), "not in the library");
  assert.equal(preflight(f.root).skills, "present");
  assert.deepEqual(f.create(), { skills: true });
  assert.deepEqual(verify(f.archive, f.key), { skills: true });
  const bytes = readFileSync(f.archive);
  for (const term of [skills, "Private example", "Synthetic example"])
    assert.ok(!bytes.includes(term));
  assert.throws(() => verify(f.archive, f.key, f.root));
  assert.deepEqual(f.extract(), { skills: true });
  const restored = join(f.stage, skills);
  assert.deepEqual(readdirSync(dirname(restored)), ["library.sqlite"]);
  assert.equal(statSync(dirname(restored)).mode & 0o777, 0o700);
  assert.equal(statSync(restored).mode & 0o777, 0o600);
  assert.deepEqual(readFileSync(restored), original);
  const db = new DatabaseSync(restored);
  try {
    const find = db.prepare(
      "SELECT versions FROM drafts WHERE owner=? AND id=?",
    );
    assert.equal(find.get("unknown", "same-id"), undefined);
    for (const owner of ["first", "second"]) {
      const rows = JSON.parse(find.get(owner, "same-id").versions);
      assert.deepEqual(
        rows.map((v) => v.draft.body),
        [
          `Private example ${owner} revision 2`,
          `Private example ${owner} revision 1`,
        ],
      );
    }
    db.exec("DELETE FROM drafts");
  } finally {
    db.close();
  }
  assert.deepEqual(readFileSync(file), original);
  assert.throws(f.extract);
});

test("Skills is not optional when unsafe, linked, corrupt, swapped or left with sidecars", (t) => {
  const f = fixture(t);
  const file = addLibrary(f);
  const bytes = readFileSync(file);
  function blocked() {
    assert.equal(preflight(f.root).skills, "blocked");
    assert.throws(f.create);
    assert.ok(!existsSync(f.archive));
  }
  chmodSync(dirname(file), 0o755);
  blocked();
  chmodSync(dirname(file), 0o700);
  chmodSync(file, 0o666);
  blocked();
  chmodSync(file, 0o600);
  linkSync(file, file + ".alias");
  blocked();
  rmSync(file + ".alias");
  for (const suffix of ["-wal", "-shm", "-journal"]) {
    privateWrite(file + suffix, "");
    blocked();
    rmSync(file);
    blocked(); // orphan sidecar
    rmSync(file + suffix);
    privateWrite(file, bytes);
  }
  for (const data of [
    readFileSync(f.path(sources.proactive)),
    bytes.subarray(0, bytes.length - 512),
    Buffer.from(bytes).fill(2, 18, 20),
  ]) {
    privateWrite(file, data);
    assert.throws(f.create);
  }
  privateWrite(file, bytes);
  const db = new DatabaseSync(file);
  db.exec("UPDATE drafts SET versions='invalid'");
  db.close();
  assert.throws(f.create);
  rmSync(file);
  symlinkSync(file + ".absent", file);
  blocked();
  rmSync(dirname(file), { recursive: true });
  symlinkSync(f.root, dirname(file));
  blocked();
});

test("Skills changed between stopped reads cannot produce an archive", (t) => {
  const f = fixture(t);
  const file = addLibrary(f);
  const deserialize = DatabaseSync.prototype.deserialize;
  // Change only the source after snapshot one, during in-memory validation.
  const hook = t.mock.method(
    DatabaseSync.prototype,
    "deserialize",
    function (data) {
      const db = new DatabaseSync(file);
      db.exec("DELETE FROM drafts");
      db.close();
      return deserialize.call(this, data);
    },
    { times: 1 },
  );
  assert.throws(f.create);
  assert.equal(hook.mock.callCount(), 1);
  assert.ok(!existsSync(f.archive));
  assert.deepEqual(f.create(), { skills: true }); // stable, empty library
});

// Independently construct the 0.1.1 envelope, not a round trip through pack().
function oldEnvelope(f, names) {
  const magic = Buffer.from("PiAddons01");
  const key = readFileSync(f.key).subarray(Buffer.byteLength("PiAddonsKey01"));
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(magic);
  const entries = names.map((name) => [
    name,
    readFileSync(f.path(name), "base64"),
  ]);
  privateWrite(
    f.archive,
    Buffer.concat([
      magic,
      nonce,
      cipher.update(JSON.stringify(entries)),
      cipher.final(),
      cipher.getAuthTag(),
    ]),
  );
}

test("legacy archive stays readable at the previous entry limit; Skills adds one slot only", (t) => {
  const f = fixture(t);
  const journals = Array.from(
    { length: 64 },
    (_, i) => `forge-telegram/${12345 + i}.state.json`,
  );
  for (const name of journals.slice(1))
    privateWrite(f.path(name), readFileSync(f.path(state)));
  oldEnvelope(f, [
    "forge-scheduler/agenda.sqlite",
    "forge-proactive/review.sqlite",
    "forge-telegram/bots.json",
    "forge-telegram/memory-default.json",
    ...journals,
  ]);
  addLibrary(f); // archive coverage must not depend on the current source tree
  assert.deepEqual(verify(f.archive, f.key), { skills: false });
  assert.deepEqual(f.extract(), { skills: false });
  assert.ok(!existsSync(join(f.stage, dirname(skills))));
  assert.equal(readdirSync(join(f.stage, "forge-telegram")).length, 66);
  rmSync(f.archive);
  assert.deepEqual(f.create(), { skills: true });
  assert.deepEqual(verify(f.archive, f.key), { skills: true });
});

test("authenticated but invalid Skills archives fail before staging", (t) => {
  const f = fixture(t);
  const file = addLibrary(f);
  const names = [...Object.values(sources), skills];
  oldEnvelope(f, [...names, skills]);
  assert.throws(f.extract);
  oldEnvelope(f, [...names, "forge-skills/../forge-skills/library.sqlite"]);
  assert.throws(f.extract);
  rmSync(file);
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE drafts(body TEXT)");
  db.close();
  oldEnvelope(f, names);
  assert.throws(f.extract);
  assert.ok(!existsSync(f.stage));
});

test("reject incomplete Skills revisions, including a damaged older version", (t) => {
  const f = fixture(t);
  const file = addLibrary(f);
  for (const bad of [
    null,
    {},
    { revision: 1, at: 100, draft: { name: "name" } },
  ]) {
    const db = new DatabaseSync(file);
    try {
      const [head] = JSON.parse(
        db.prepare("SELECT versions FROM drafts LIMIT 1").get().versions,
      );
      db.prepare("UPDATE drafts SET versions=?").run(
        JSON.stringify([head, bad]),
      );
    } finally {
      db.close();
    }
    assert.throws(f.create);
    assert.ok(!existsSync(f.archive));
  }
});
