import { createHash, randomUUID } from "node:crypto";
import type { Command, Mode, Settings, Source } from "./contract.ts";
import { change, type Data } from "./core.ts";
import type { store } from "./store.ts";

type DB = ReturnType<typeof store>;
type Link = { target: string; defaultsScope?: string; returns?: unknown };
export type Policy = {
  version: string;
  returnsFrom?: number;
  lastOff?: number;
} & Partial<Record<Source, boolean>>;
const sources = ["returns", "tasks", "goals"] as const;
const stale = "Settings changed. Refresh before trying again.";

// Keep the pre-existing runtime flags for the observation engine. Never use them
// as defaults. Only an explicit local choice can win over a configured source.
function set(d: Data, key: Source, on: boolean, now: number) {
  const active = key === "returns" ? !!d.returnsSince : !!d[key];
  if (active === on) return;
  const action = on ? (`${key}On` as const) : (`${key}Off` as const);
  if (change(d, { action, revision: d.revision }, undefined, now, d.pin))
    throw Error("Source unavailable");
}

// A new target cannot carry over inherited access. Keep explicit opt-outs on
// disconnect for the same pinned bot, but never reuse an old authorization.
export function detach(d: Data, now: number) {
  const prefs = d.preferences;
  if (!prefs) return;
  for (const key of sources) {
    if (!prefs.modes[key]) continue;
    set(d, key, false, now);
    if (prefs.modes[key] !== "off") delete prefs.modes[key];
  }
  if (!Object.keys(prefs.modes).length) delete d.preferences;
}

export function resolve(
  db: DB,
  session: string,
  person: string,
  link: Link | undefined,
  now: number,
) {
  const d = db.get(session, person);
  if (!d?.pin) return { d };
  const scope = link?.defaultsScope;
  const prefs = d.preferences?.pin === d.pin ? d.preferences : undefined;
  if (link?.target !== d.pin || (prefs && scope !== prefs.scope))
    return { d, suspended: true };
  // Older Telegram versions have no stable scope. Preserve per-session mode.
  if (!scope || !/^[a-f0-9]{64}$/.test(scope)) return { d };
  const policy = db.policy(person, scope);
  const revision = d.revision;
  const modes = prefs?.modes ?? {};
  if (!d.paused) {
    for (const key of sources) {
      if (policy[key] === undefined && !modes[key]) continue;
      if (!modes[key]) {
        modes[key] = "default";
        d.preferences = { scope, pin: d.pin, modes };
        d.revision++;
      }
      const inherited = modes[key] === "default";
      const enabled = inherited ? policy[key] === true : modes[key] === "on";
      if (key === "returns" && enabled) {
        // Even when no tick ran between Off and On, skip watches from the gap.
        if (
          inherited &&
          d.returnsSince &&
          policy.lastOff &&
          d.returnsSince <= policy.lastOff
        )
          set(d, key, false, now);
        if (!d.returnsSince && typeof link.returns === "function") {
          const start = inherited
            ? Math.max(
                d.pinnedAt ?? 0,
                policy.returnsFrom ?? now,
                (policy.lastOff ?? 0) + 1,
              )
            : now;
          set(d, key, true, start);
        }
      } else set(d, key, enabled, now);
    }
    if (d.revision !== revision) db.put(session, person, d);
  }
  const settings: Settings = {
    version: createHash("sha256")
      .update(
        JSON.stringify([
          person,
          session,
          scope,
          d.pin,
          d.revision,
          policy.version,
        ]),
      )
      .digest("hex"),
    rows: sources.map((source) => ({
      source,
      universal:
        policy[source] === undefined ? "unset" : policy[source] ? "on" : "off",
      local: modes[source] ?? "default",
    })),
  };
  return { d, settings, scope, policy };
}

export function configure(
  db: DB,
  session: string,
  person: string,
  live: ReturnType<typeof resolve>,
  input: Command,
  now: number,
) {
  const { d, settings, scope, policy } = live;
  const { source, mode, action } = input;
  if (
    !d ||
    d.paused ||
    !scope ||
    !settings ||
    !policy ||
    !source ||
    !mode ||
    input.revision !== d.revision ||
    input.expected !== settings.version
  )
    return stale;
  if (action === "universal" && mode !== "default") {
    const on = mode === "on";
    if (policy[source] === on) return "";
    const next = { ...policy, version: randomUUID(), [source]: on };
    if (source === "returns") {
      if (on) next.returnsFrom = now;
      else next.lastOff = now;
    }
    // One CAS, no enumeration and no writes to other bots.
    return db.replace(person, scope, policy.version, next) ? "" : stale;
  }
  if (action !== "override") return stale;
  const modes: Partial<Record<Source, Mode>> =
    d.preferences?.pin === d.pin ? d.preferences.modes : {};
  if (mode === "default" && policy[source] === undefined) {
    delete modes[source];
    set(d, source, false, now);
  } else {
    if (
      source === "returns" &&
      mode === "default" &&
      !d.returnsSince &&
      policy.returns
    ) {
      // Returning from an opt-out cannot expose old watches.
      d.pinnedAt = now;
    }
    modes[source] = mode;
  }
  d.preferences = { scope, pin: d.pin, modes };
  d.revision++;
  db.put(session, person, d);
  return "";
}
