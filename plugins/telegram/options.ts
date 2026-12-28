import type { BridgeConfig } from "./bridge.ts";
// The integrations share the same in-process envelope, not the same grants.
export function offersFor(
  c: BridgeConfig,
  input: unknown,
): unknown[] | undefined {
  if (
    input &&
    typeof input === "object" &&
    "session" in input &&
    input.session === c.session &&
    "person" in input &&
    input.person === c.person &&
    "offers" in input &&
    Array.isArray(input.offers)
  )
    return input.offers;
}

export type Options = {
  disabled?: boolean;
  menu?: "essential" | "complete";
  media?: boolean;
  zip?: boolean;
  followups?: boolean;
  followupRounds?: boolean;
  progress?: boolean;
  commentary?: boolean;
  receipts?: boolean;
  usage?: boolean;
  quiet?: { start: number; end: number; zone: string };
  memory?: boolean;
};
// Only listed preferences inherit. Keep capability flags local to each bot.
const preferences = ["menu", "progress", "quiet", "receipts", "usage"] as const;
const botFlags = [
  "disabled",
  "media",
  "zip",
  "followups",
  "followupRounds",
  "commentary",
  "memory",
] as const;
const flags = [...botFlags, "progress", "receipts", "usage"] as const;
export function checkOptions(c: Options) {
  if (c.menu !== undefined && !["essential", "complete"].includes(c.menu))
    throw Error("Invalid menu");
  for (const key of flags) {
    const flag = c[key];
    if (flag !== undefined && typeof flag !== "boolean")
      throw Error("Invalid option");
  }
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
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validAccount(c: Pick<BridgeConfig, "person" | "user">) {
  return (
    typeof c.person === "string" &&
    uuid.test(c.person) &&
    typeof c.user === "string" &&
    /^\d{1,16}$/.test(c.user)
  );
}

const defaultKeys = ["person", "user", ...preferences];
function onlyKeys(value: unknown, keys: readonly string[]) {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    throw Error("Invalid configuration field");
}

// Work on a freshly parsed copy only. Never persist inherited settings or
// expand this allowlist from Options: capability consent stays on each bot.
function configuredBots(raw: string) {
  const file = JSON.parse(raw);
  const legacy = Array.isArray(file);
  const bots = legacy ? file : file?.bots;
  if (!Array.isArray(bots) || bots.length > 32)
    throw Error("Invalid configuration");
  if (legacy) return bots;
  onlyKeys(file, ["defaults", "bots"]);
  if (!Array.isArray(file.defaults) || file.defaults.length > 32)
    throw Error("Invalid defaults");
  const defaults = new Map<string, Options>();
  for (const row of file.defaults) {
    onlyKeys(row, defaultKeys);
    if (!validAccount(row)) throw Error("Invalid defaults account");
    const account = `${row.person}:${row.user}`;
    if (defaults.has(account)) throw Error("Duplicate defaults");
    if (row.quiet !== undefined) onlyKeys(row.quiet, ["start", "end", "zone"]);
    checkOptions(row);
    defaults.set(account, row);
  }
  for (const bot of bots) {
    onlyKeys(bot, [
      ...defaultKeys,
      ...botFlags,
      "session",
      "topic",
      "token",
      "secret",
    ]);
    if (!validAccount(bot)) throw Error("Invalid Telegram account");
    const row = defaults.get(`${bot.person}:${bot.user}`);
    for (const key of preferences)
      if (row?.[key] !== undefined && !Object.hasOwn(bot, key))
        bot[key] = row[key];
    // Explicitly opt this bot out of a whole schedule, not out of /quiet.
    if (bot.quiet === false) delete bot.quiet;
    else if (bot.quiet !== undefined)
      onlyKeys(bot.quiet, ["start", "end", "zone"]);
    checkOptions(bot);
  }
  return bots;
}

// Docker secrets stay outside Pi's data volume. Never accept arbitrary file paths.
export async function resolveBindings(
  raw: string,
  read: (name: string) => Promise<string>,
) {
  const entries = configuredBots(raw);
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
