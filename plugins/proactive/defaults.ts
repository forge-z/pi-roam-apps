import { createHash, randomUUID } from "node:crypto";
import type { Command, Level, Mode, Settings, Source } from "./contract.ts";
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
function active(d: Data, key: Source) {
  return key === "returns" ? !!d.returnsSince : !!d[key];
}
function set(d: Data, key: Source, on: boolean, now: number) {
  if (active(d, key) === on) return;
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

type Path = Awaited<ReturnType<typeof import("./private.ts").privatePath>>;
const asMode = (value: boolean | undefined): Mode =>
  value === undefined ? "default" : value ? "on" : "off";

export function resolve(
  db: DB,
  session: string,
  person: string,
  getLink: () => Link | undefined,
  now: number,
  path: Path,
) {
  const d = db.get(session, person);
  if (!d) return { d };
  const link = d.pin ? getLink() : undefined;
  const prefs = d.preferences?.pin === d.pin ? d.preferences : undefined;
  if (
    d.pin &&
    (link?.target !== d.pin || (prefs && link.defaultsScope !== prefs.scope))
  )
    return { d, suspended: true };
  const scope =
    d.pin && link?.defaultsScope && /^[a-f0-9]{64}$/.test(link.defaultsScope)
      ? link.defaultsScope
      : undefined;
  const policy = scope ? db.policy(person, scope) : undefined;
  // Only "Inherit things" cuts configuration. Private controls access, not
  // configuration. Include even the cut portion in the optimistic version.
  const start = Math.max(
    0,
    path.findLastIndex((p) => !p.inherit),
  );
  const places = path.slice(start, -1).map(({ workspace, label }) => {
    const key = `place:${workspace}`;
    return { label, key, policy: db.policy(person, key) };
  });
  const revision = d.revision;
  const modes = prefs?.modes ?? {};
  const rows: Settings["rows"] = [];
  for (const source of sources) {
    const returns = source === "returns";
    if (returns && !policy) continue;
    const chat = returns ? undefined : d.chat?.[source];
    const account = policy?.[source];
    const levels: Level[] = [];
    const push = (
      label: string,
      action: Level["action"],
      mode: Mode,
      index = 0,
    ) => levels.push({ label, action, mode, index });
    const place = (i: number) => {
      const p = places[i]!;
      push(p.label, "place", asMode(p.policy[source]), i);
    };
    if (!returns && !start) place(0);
    if (policy) push("Telegram account", "universal", asMode(account));
    if (!returns) {
      for (let i = start ? 0 : 1; i < places.length; i++) place(i);
      push("This chat", "chat", chat ?? "default");
    }
    if (policy) push("This bot", "override", modes[source] ?? "default");
    const winner = levels.findLast((l) => l.mode !== "default");
    const managed = !!winner || !!modes[source] || !!chat;
    const on = managed ? winner?.mode === "on" : active(d, source);
    rows.push({
      source,
      levels,
      origin: winner?.label ?? (on ? "Earlier setting" : "Built-in"),
      on,
    });
    if (d.paused || !managed) continue;
    if (scope && account !== undefined && !modes[source]) {
      modes[source] = "default";
      d.preferences = { scope, pin: d.pin, modes };
      d.revision++;
    }
    if (!returns) {
      // Mark a source once it follows a place. Never persist a copy of the
      // inherited choice as a local exception (including after a move).
      if (winner?.action === "place" && !chat) {
        (d.chat ??= {})[source] = "default";
        d.revision++;
      }
      set(d, source, on, now);
    } else if (on && policy) {
      const inherited = modes.returns === "default";
      const lastOff = policy.lastOff ?? 0;
      if (inherited && d.returnsSince && lastOff && d.returnsSince <= lastOff)
        set(d, source, false, now);
      if (!d.returnsSince && typeof link?.returns === "function") {
        const since = inherited
          ? Math.max(d.pinnedAt ?? 0, policy.returnsFrom ?? now, lastOff + 1)
          : now;
        set(d, source, true, since);
      }
    } else set(d, source, false, now);
  }
  if (revision !== d.revision) db.put(session, person, d);
  const snapshot = JSON.stringify([
    person,
    session,
    path,
    d.pin,
    d.revision,
    scope,
    policy?.version,
    places.map((p) => p.policy.version),
  ]);
  const version = createHash("sha256").update(snapshot).digest("hex");
  const settings: Settings = { version, rows };
  return { d, settings, scope, policy, places };
}

export function configure(
  db: DB,
  session: string,
  person: string,
  live: ReturnType<typeof resolve>,
  input: Command,
  now: number,
) {
  const { d, settings, scope, policy, places } = live;
  const { source, mode, action, index = 0, revision, expected } = input;
  if (!d || d.paused || !settings || !source || !mode) return stale;
  if (revision !== d.revision || expected !== settings.version) return stale;
  const level = settings.rows
    .find((r) => r.source === source)
    ?.levels.find((l) => l.action === action && l.index === index);
  if (!level) return stale;
  if (action === "universal" || action === "place") {
    const place = action === "place" ? places[index] : undefined;
    const key = place?.key ?? scope;
    const current = place?.policy ?? policy;
    if (!current || !key || (source === "returns" && mode === "default"))
      return stale;
    if (level.mode === mode) return "";
    const next = { ...current, version: randomUUID() };
    if (mode === "default") delete next[source];
    else next[source] = mode === "on";
    if (source === "returns") {
      if (mode === "on") next.returnsFrom = now;
      else next.lastOff = now;
    }
    return db.replace(person, key, current.version, next) ? "" : stale;
  }
  if (action === "chat" && source !== "returns") {
    (d.chat ??= {})[source] = mode;
  } else if (action === "override" && scope && policy) {
    const modes = d.preferences?.pin === d.pin ? d.preferences.modes : {};
    if (
      source === "returns" &&
      mode === "default" &&
      !d.returnsSince &&
      policy.returns
    )
      d.pinnedAt = now;
    modes[source] = mode;
    d.preferences = { scope, pin: d.pin, modes };
  } else return stale;
  d.revision++;
  db.put(session, person, d);
  return "";
}
