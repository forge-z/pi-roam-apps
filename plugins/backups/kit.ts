// Offline only. Never import this module into a facet.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  closeSync,
  constants,
  fsyncSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import {
  sources,
  skills,
  policy,
  journal,
  folder,
  regular,
  check,
  checkSidecars,
} from "./sources.ts";
const magic = Buffer.from("PiAddons01");
const keyHeader = Buffer.from("PiAddonsKey01");
const maxDB = 32 * 1024 * 1024,
  maxArchive = 96 * 1024 * 1024;
const required = Object.values(sources);
const legacyLimit = 68; // Required files, policy and up to 64 Telegram journals.
const allowed = (name: string) =>
  required.some((x) => x === name) ||
  name === skills ||
  name === policy ||
  journal.test(name);
type Entry = [string, Buffer];
function load(file: string, max: number, priv = true) {
  const s = regular(file, max, priv);
  const fd = openSync(
    file,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = fstatSync(fd);
    check(
      s.ino === stat.ino &&
        s.dev === stat.dev &&
        s.size === stat.size &&
        stat.ctimeMs === s.ctimeMs,
    );
    const bytes = Buffer.alloc(s.size);
    let n = 0;
    while (n < s.size) {
      const count = readSync(fd, bytes, n, bytes.length - n, n);
      check(count > 0);
      n += count;
    }
    check(fstatSync(fd).ctimeMs === s.ctimeMs);
    return bytes;
  } finally {
    closeSync(fd);
  }
}
function write(file: string, data: Buffer) {
  const fd = openSync(file, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch (e) {
    unlinkSync(file);
    throw e;
  }
}
function keyBytes(path: string) {
  folder(dirname(path));
  const raw = load(path, keyHeader.length + 32);
  check(raw.subarray(0, keyHeader.length).equals(keyHeader));
  const key = raw.subarray(keyHeader.length);
  check(key.length === 32);
  return key;
}
export function keygen(path: string) {
  folder(dirname(path));
  const key = randomBytes(32);
  try {
    write(path, Buffer.concat([keyHeader, key]));
  } finally {
    key.fill(0);
  }
}
function validateSkills(db: DatabaseSync) {
  check(
    db.prepare("PRAGMA integrity_check(1)").get()?.integrity_check === "ok",
  );
  const columns = db.prepare("PRAGMA table_info(drafts)").all();
  const expected = ["owner", "id", "versions"];
  check(
    columns.length === expected.length &&
      columns.every(
        (column, i) =>
          column.name === expected[i] &&
          column.type === "TEXT" &&
          column.notnull === 1 &&
          column.pk === [1, 2, 0][i],
      ),
  );
  // A structurally sound database can still have unreadable revision lists.
  for (const row of db.prepare("SELECT versions FROM drafts").iterate()) {
    check(typeof row.versions === "string");
    const versions: unknown = JSON.parse(String(row.versions));
    check(
      Array.isArray(versions) && versions.length > 0 && versions.length <= 20,
    );
    for (const v of versions) {
      check(
        Number.isSafeInteger(v?.revision) &&
          v.revision > 0 &&
          Number.isSafeInteger(v.at),
      );
      if (v.restoredFrom !== undefined)
        check(Number.isSafeInteger(v.restoredFrom));
      for (const key of ["name", "description", "triggers", "body"])
        check(typeof v.draft?.[key] === "string");
    }
  }
}
// Offline shape check only. Preserve the original bytes; never resolve a
// secret, apply defaults or depend on the Telegram plugin being installed.
function telegramBots(value: unknown) {
  if (Array.isArray(value)) return value;
  check(
    value &&
      typeof value === "object" &&
      "bots" in value &&
      "defaults" in value,
  );
  check(
    Object.keys(value).length === 2 &&
      Array.isArray(value.defaults) &&
      value.defaults.length <= 32,
  );
  const seen = new Set<string>();
  const fields = [
    "person",
    "user",
    "menu",
    "progress",
    "quiet",
    "receipts",
    "usage",
  ];
  for (const row of value.defaults) {
    check(
      row &&
        Object.keys(row).every((k) => fields.includes(k)) &&
        typeof row.person === "string" &&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.person) &&
        typeof row.user === "string" &&
        /^\d{1,16}$/.test(row.user),
    );
    const key = `${row.person}:${row.user}`;
    check(!seen.has(key));
    seen.add(key);
    check(
      row.menu === undefined ||
        row.menu === "essential" ||
        row.menu === "complete",
    );
    for (const flag of [row.progress, row.receipts, row.usage])
      check(flag === undefined || typeof flag === "boolean");
    const q = row.quiet;
    if (q !== undefined) {
      check(
        q &&
          Object.keys(q).length === 3 &&
          typeof q.zone === "string" &&
          q.zone.length <= 80 &&
          [q.start, q.end].every(
            (h) => Number.isInteger(h) && h >= 0 && h < 24,
          ) &&
          q.start !== q.end,
      );
      new Intl.DateTimeFormat("en", { timeZone: q.zone });
    }
  }
  return value.bots;
}
function validate(entries: Entry[]) {
  const names = new Set<string>();
  check(entries.length >= required.length && entries.length <= legacyLimit + 1);
  for (const [name, data] of entries) {
    check(allowed(name) && !names.has(name));
    names.add(name);
    if (name.endsWith(".sqlite")) {
      check(
        data.length >= 512 &&
          data.length <= maxDB &&
          data.subarray(0, 16).toString() === "SQLite format 3\0" &&
          data[18] === 1 &&
          data[19] === 1,
      );
      const db = new DatabaseSync(":memory:", { allowExtension: false });
      try {
        if (!("deserialize" in db) || typeof db.deserialize !== "function")
          throw Error("Node 26 required");
        db.deserialize(data);
        db.exec(
          "PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA temp_store=MEMORY",
        );
        const has = db.prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
        );
        if (name === skills) {
          check(has.get("drafts"));
          validateSkills(db);
        } else {
          check(
            db.prepare("PRAGMA quick_check(1)").get()?.quick_check === "ok",
          );
          for (const table of name === sources.scheduler
            ? ["reminders", "history", "reports", "receipts"]
            : ["reviews"])
            check(has.get(table));
        }
      } finally {
        db.close();
      }
    } else {
      check(data.length <= 65536);
      const value = JSON.parse(
        new TextDecoder("utf8", { fatal: true }).decode(data),
      );
      if (name === sources.telegram) {
        const bots = telegramBots(value);
        check(Array.isArray(bots) && bots.length <= 32);
        for (const bot of bots)
          check(
            bot &&
              typeof bot.session === "string" &&
              typeof bot.person === "string" &&
              typeof bot.user === "string" &&
              (typeof bot.token === "string") !==
                (typeof bot.secret === "string"),
          );
      } else if (name === policy)
        check(
          typeof value?.person === "string" && typeof value.user === "string",
        );
      else
        check(
          typeof value?.binding === "string" &&
            Number.isSafeInteger(value.offset) &&
            Number.isSafeInteger(value.since) &&
            value.pending === undefined,
        );
    }
  }
  check(required.every((s) => names.has(s)));
  check(entries.length <= legacyLimit || names.has(skills));
}
function snapshot(root: string) {
  folder(root, false);
  for (const dir of ["forge-scheduler", "forge-proactive", "forge-telegram"])
    folder(join(root, dir));
  const extra = readdirSync(join(root, "forge-telegram"))
    .map((n) => "forge-telegram/" + n)
    .filter((n) => n === policy || journal.test(n))
    .sort();
  check(extra.filter((n) => journal.test(n)).length <= 64);
  const library = join(root, skills);
  const dir = dirname(library);
  if (lstatSync(dir, { throwIfNoEntry: false })) {
    folder(dir);
    // Only clean absence is optional. Never ignore an orphan journal or link.
    if (lstatSync(library, { throwIfNoEntry: false })) extra.push(skills);
    else checkSidecars(library);
  }
  return [...required, ...extra].map((name): Entry => {
    const path = join(root, name);
    const sql = name.endsWith(".sqlite");
    if (sql) checkSidecars(path);
    const data = load(path, sql ? maxDB : 65536, !sql);
    if (sql) checkSidecars(path);
    return [name, data];
  });
}
function unlock(key: Buffer, archive: Buffer): Entry[] {
  const n = magic.length;
  check(
    archive.length > n + 28 &&
      archive.length <= maxArchive &&
      archive.subarray(0, n).equals(magic),
  );
  const cipher = createDecipheriv(
    "aes-256-gcm",
    key,
    archive.subarray(n, n + 12),
    { authTagLength: 16 },
  );
  cipher.setAAD(magic);
  cipher.setAuthTag(archive.subarray(-16));
  const plain = Buffer.concat([
    cipher.update(archive.subarray(n + 12, -16)),
    cipher.final(),
  ]);
  try {
    const raw: unknown = JSON.parse(plain.toString());
    check(Array.isArray(raw) && raw.length <= legacyLimit + 1);
    const entries = raw.map((pair): Entry => {
      check(
        Array.isArray(pair) &&
          pair.length === 2 &&
          typeof pair[0] === "string" &&
          allowed(pair[0]) &&
          typeof pair[1] === "string",
      );
      const data = Buffer.from(pair[1], "base64");
      check(data.toString("base64") === pair[1]);
      return [pair[0], data];
    });
    validate(entries);
    return entries;
  } finally {
    plain.fill(0);
  }
}
function coverage(entries: Entry[]) {
  return { skills: entries.some(([name]) => name === skills) };
}
export function pack(server: string, keyFile: string, output: string) {
  const root = resolve(server);
  check(
    !resolve(output).startsWith(root + sep) &&
      !resolve(keyFile).startsWith(root + sep),
  );
  folder(dirname(output));
  const key = keyBytes(keyFile);
  try {
    const entries = snapshot(root);
    validate(entries);
    const plain = Buffer.from(
      JSON.stringify(
        entries.map(([name, data]) => [name, data.toString("base64")]),
      ),
    );
    check(plain.length + magic.length + 12 + 16 <= maxArchive);
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(magic);
    const archive = Buffer.concat([
      magic,
      iv,
      cipher.update(plain),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    plain.fill(0);
    const again = snapshot(root);
    check(
      entries.length === again.length &&
        entries.every(
          ([name, data], i) =>
            name === again[i]![0] && data.equals(again[i]![1]),
        ),
    );
    write(output, archive);
    const saved = load(output, maxArchive);
    check(archive.equals(saved));
    return coverage(unlock(key, saved));
  } finally {
    key.fill(0);
  }
}
export function verify(file: string, keyFile: string, destination?: string) {
  folder(dirname(file));
  const key = keyBytes(keyFile);
  try {
    const entries = unlock(key, load(file, maxArchive));
    if (destination === undefined) return coverage(entries);
    // Never extract over existing content, even an empty directory.
    folder(dirname(destination));
    mkdirSync(destination, { mode: 0o700 });
    try {
      for (const dir of new Set(entries.map(([name]) => dirname(name))))
        mkdirSync(join(destination, dir), { mode: 0o700 });
      for (const [name, data] of entries) {
        const out = join(destination, name);
        write(out, data);
        check(load(out, maxDB).equals(data));
      }
    } catch (e) {
      rmSync(destination, { recursive: true, force: true });
      throw e;
    }
    return coverage(entries);
  } finally {
    key.fill(0);
  }
}
