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
import { sources, policy, journal, folder, regular, check } from "./sources.ts";
const magic = Buffer.from("PiAddons01");
const keyHeader = Buffer.from("PiAddonsKey01");
const maxDB = 32 * 1024 * 1024,
  maxArchive = 96 * 1024 * 1024;
const required = Object.values(sources);
const allowed = (name: string) =>
  required.some((x) => x === name) || name === policy || journal.test(name);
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
function validate(entries: Entry[]) {
  const names = new Set<string>();
  check(entries.length >= 3 && entries.length <= 68);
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
        check(db.prepare("PRAGMA quick_check(1)").get()?.quick_check === "ok");
        const has = db.prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",
        );
        for (const table of name === sources.scheduler
          ? ["reminders", "history", "reports", "receipts"]
          : ["reviews"])
          check(has.get(table));
      } finally {
        db.close();
      }
    } else {
      check(data.length <= 65536);
      const value = JSON.parse(
        new TextDecoder("utf8", { fatal: true }).decode(data),
      );
      if (name === sources.telegram) {
        check(Array.isArray(value) && value.length <= 32);
        for (const bot of value)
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
}
function snapshot(root: string) {
  folder(root, false);
  for (const dir of ["forge-scheduler", "forge-proactive", "forge-telegram"])
    folder(join(root, dir));
  const extra = readdirSync(join(root, "forge-telegram"))
    .map((n) => "forge-telegram/" + n)
    .filter((n) => n === policy || journal.test(n))
    .sort();
  check(extra.length <= 65);
  return [...required, ...extra].map((name): Entry => {
    const path = join(root, name);
    const sql = name.endsWith(".sqlite");
    if (sql)
      for (const suffix of ["-wal", "-shm", "-journal"])
        check(!lstatSync(path + suffix, { throwIfNoEntry: false }));
    return [name, load(path, sql ? maxDB : 65536, !sql)];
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
    check(Array.isArray(raw) && raw.length <= 68);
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
    unlock(key, saved);
  } finally {
    key.fill(0);
  }
}
export function verify(file: string, keyFile: string, destination?: string) {
  folder(dirname(file));
  const key = keyBytes(keyFile);
  try {
    const entries = unlock(key, load(file, maxArchive));
    if (!destination) return;
    // Never extract over existing content, even an empty directory.
    folder(dirname(destination));
    mkdirSync(destination, { mode: 0o700 });
    try {
      for (const dir of [
        "forge-scheduler",
        "forge-proactive",
        "forge-telegram",
      ])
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
  } finally {
    key.fill(0);
  }
}
