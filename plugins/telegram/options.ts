import type { BridgeConfig } from "./bridge.ts";
export type Options = {
  menu?: "essential" | "complete";
  media?: boolean;
  zip?: boolean;
  followups?: boolean;
  followupRounds?: boolean;
  progress?: boolean;
  commentary?: boolean;
  receipts?: boolean;
  quiet?: { start: number; end: number; zone: string };
  memory?: boolean;
};
export function checkOptions(c: Options) {
  if (c.menu !== undefined && !["essential", "complete"].includes(c.menu))
    throw Error("Invalid menu");
  for (const flag of [
    c.media,
    c.zip,
    c.followups,
    c.followupRounds,
    c.progress,
    c.commentary,
    c.memory,
    c.receipts,
  ])
    if (flag !== undefined && typeof flag !== "boolean")
      throw Error("Invalid option");
  if (c.followupRounds && !c.followups)
    throw Error("Rounds require follow-ups");
  if (c.quiet !== undefined) {
    const { start, end, zone } = c.quiet;
    if (
      ![start, end].every((x) => Number.isInteger(x) && x >= 0 && x < 24) ||
      start === end ||
      typeof zone !== "string" ||
      zone.length > 80
    )
      throw Error("Invalid quiet hours");
    new Intl.DateTimeFormat("en", { timeZone: zone });
  }
}
export function quiet(c: Options, now: number) {
  if (!c.quiet) return false;
  const { zone, start, end } = c.quiet;
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: zone,
    }).format(now),
  );
  return start < end
    ? hour >= start && hour < end
    : hour >= start || hour < end;
}
// Docker secrets stay outside Pi's data volume. Never accept arbitrary file paths.
export async function resolveBindings(
  raw: string,
  read: (name: string) => Promise<string>,
) {
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.length > 32)
    throw Error("Invalid configuration");
  for (const c of entries) {
    if (c.secret !== undefined) {
      if (
        c.token !== undefined ||
        typeof c.secret !== "string" ||
        !/^pi_telegram_[a-zA-Z0-9_-]{1,64}$/.test(c.secret)
      )
        throw Error("Invalid secret reference");
      c.token = (await read(c.secret)).trim();
      delete c.secret;
    }
  }
  return entries as BridgeConfig[];
}
export const commands = [
  { command: "menu", description: "Open Pi Roam" },
  { command: "model", description: "Select a session model" },
  { command: "thinking", description: "Set reasoning effort" },
  { command: "crons", description: "View reminders" },
  { command: "status", description: "Connection status" },
  { command: "quiet", description: "Mute notifications" },
  { command: "sound", description: "Enable sound" },
  { command: "file", description: "Last reply as TXT" },
  { command: "help", description: "Help" },
  { command: "start", description: "Start" },
];
