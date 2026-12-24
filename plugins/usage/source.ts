import { homedir } from "node:os";
import { join } from "node:path";
import { constants } from "node:fs";
import { open, lstat } from "node:fs/promises";
import { codex } from "./codex.ts";
import { windows } from "./official.ts";
import type { Window } from "./official.ts";
export type Group = { name: "ChatGPT" | "Claude"; rows: Window[]; at: number };
async function read(path: string) {
  const f = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const s = await f.stat();
    if (
      !s.isFile() ||
      s.uid !== process.getuid?.() ||
      s.mode & 0o077 ||
      s.size > 2048
    )
      throw Error();
    const b = Buffer.alloc(2049);
    const { bytesRead } = await f.read(b);
    if (bytesRead > 2048) throw Error();
    return {
      data: JSON.parse(b.subarray(0, bytesRead).toString()),
      at: Math.floor(s.mtimeMs),
    };
  } finally {
    await f.close();
  }
}
async function localCodex(path: string, home: string) {
  const s = await lstat(path);
  if (
    !s.isFile() ||
    s.uid !== process.getuid?.() ||
    s.mode & 0o022 ||
    !(s.mode & 0o100)
  )
    return [];
  return codex(path, home);
}
export function source(home = homedir(), load = localCodex) {
  const dir = join(home, ".pi-usage");
  let cached: Promise<Window[]> | undefined,
    at = 0;
  async function settings() {
    const dirStat = await lstat(dir);
    if (
      !dirStat.isDirectory() ||
      dirStat.uid !== process.getuid?.() ||
      dirStat.mode & 0o077
    )
      throw Error();
    return read(join(dir, "enabled.json"));
  }
  return async (): Promise<Group[]> => {
    try {
      const { data, at: revision } = await settings();
      const groups: Group[] = [];
      if (data.codex === true) {
        if (!cached || Date.now() < at || Date.now() - at >= 120000) {
          at = Date.now();
          cached = load(join(dir, "codex"), home).catch(() => []);
        }
        const rows = await cached;
        groups.push({ name: "ChatGPT", rows, at });
      } else cached = undefined;
      if (data.claude === true) {
        const snapshot = await read(join(dir, "claude.json")).catch(
          () => undefined,
        );
        if (
          snapshot &&
          snapshot.at <= Date.now() &&
          Date.now() - snapshot.at < 900000
        )
          groups.push({
            name: "Claude",
            rows: windows("Claude", snapshot.data),
            at: snapshot.at,
          });
      }
      // CLI reads can take seconds. Do not publish a sample after opt-out.
      if (groups.length) {
        const latest = await settings();
        if (
          latest.at !== revision ||
          latest.data.codex !== data.codex ||
          latest.data.claude !== data.claude
        ) {
          cached = undefined;
          return [];
        }
      }
      return groups
        .map((g) => ({
          ...g,
          rows: g.rows.filter((w) => !w.reset || w.reset > Date.now()),
        }))
        .filter((g) => g.rows.length > 0);
    } catch {
      cached = undefined;
      return [];
    }
  };
}
