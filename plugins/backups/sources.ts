import { lstatSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
export const sources = {
  scheduler: "forge-scheduler/agenda.sqlite",
  proactive: "forge-proactive/review.sqlite",
  telegram: "forge-telegram/bots.json",
} as const;
// Optional sources are outside the required set for pre-Skills archives.
export const skills = "forge-skills/library.sqlite";
export const policy = "forge-telegram/memory-default.json";
export const journal = /^forge-telegram\/[0-9]{4,16}\.state\.json$/;
export const maxDB = 32 * 1024 * 1024;
export const maxJSON = 64 * 1024;
export function check(ok: unknown): asserts ok {
  if (!ok) throw Error("Not available");
}
export function folder(path: string, priv = true) {
  const s = lstatSync(path);
  check(
    s.isDirectory() &&
      s.uid === process.getuid?.() &&
      !(s.mode & (priv ? 0o077 : 0o022)) &&
      realpathSync(path) === resolve(path),
  );
}
export function regular(path: string, max: number, priv = true) {
  const s = lstatSync(path);
  check(
    s.isFile() &&
      s.nlink === 1 &&
      s.uid === process.getuid?.() &&
      !(s.mode & (priv ? 0o077 : 0o022)) &&
      s.size > 0 &&
      s.size <= max,
  );
  return s;
}
export function checkSidecars(path: string) {
  for (const suffix of ["-wal", "-shm", "-journal"])
    check(!lstatSync(path + suffix, { throwIfNoEntry: false }));
}
export function preflight(server: string) {
  function inspect(name: string): "present" | "missing" | "blocked" {
    try {
      folder(server, false);
      folder(join(server, dirname(name)));
      const sql = name.endsWith(".sqlite");
      const path = join(server, name);
      if (sql) checkSidecars(path);
      regular(path, sql ? maxDB : maxJSON, !sql);
      return "present";
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === "ENOENT"
        ? "missing"
        : "blocked";
    }
  }
  return {
    scheduler: inspect(sources.scheduler),
    proactive: inspect(sources.proactive),
    telegram: inspect(sources.telegram),
    skills: inspect(skills),
  };
}
