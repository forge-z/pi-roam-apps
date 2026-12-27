import { randomUUID, randomInt } from "node:crypto";
import type { Command, State, Mode, Source } from "./contract.ts";
export const hour = 3600000,
  day = 24 * hour;
export const zone = "America/Sao_Paulo";
export type Task = { key: string; blocked: boolean; title: string };
type Entry = {
  id: string;
  title: string;
  kind: "deadline" | "reply";
  due: number;
  snooze: number;
  sent: boolean;
  lead?: number;
  overdueAlert?: boolean;
};
export type ReturnStatus = {
  started: number;
  kind: "waiting" | "interrupted" | "uncertain";
};
type ReturnItem = ReturnStatus & {
  sent: boolean;
  snooze: number;
  hidden: boolean;
};
export type Data = {
  // Runtime flags are observations, never a fallback after leaving a policy.
  chat?: Partial<Record<"tasks" | "goals", Mode>>;
  preferences?: {
    pin: string;
    scope: string;
    modes: Partial<Record<Source, Mode>>;
  };
  pinnedAt?: number;
  returnsSince?: number;
  returnsUnavailable?: boolean;
  returns?: ReturnItem[];
  revision: number;
  paused: boolean;
  pin: string;
  tasks: boolean;
  goals?: boolean;
  last: number;
  items: Entry[];
  seen?: {
    key: string;
    since: number;
    hidden: boolean;
    snooze: number;
    sent: boolean;
  };
};
export function empty(): Data {
  return {
    revision: randomInt(1, 1000000000),
    paused: false,
    pin: "",
    tasks: false,
    last: 0,
    items: [],
  };
}
export function observe(d: Data, t: Task | null | undefined, now: number) {
  // undefined: unavailable; null: confirmed no active task. Do not forget a dismissal during an outage.
  if (!d.tasks || t === undefined || d.seen?.key === t?.key) return;
  if (t)
    d.seen = { key: t.key, since: now, hidden: false, snooze: 0, sent: false };
  else delete d.seen;
  d.revision++;
}
function disconnectReturns(d: Data) {
  delete d.returnsSince;
  delete d.returns;
  delete d.returnsUnavailable;
}
// Keep dismissals across outages. A changed outcome for the same watch is a
// new review, not a replay of the result or permission to restart anything.
export function observeReturns(
  d: Data,
  rows: ReturnStatus[] | undefined,
  now: number,
) {
  if (!d.returnsSince || !d.pin || d.paused) return;
  const since = d.returnsSince;
  const available =
    Array.isArray(rows) &&
    rows.length <= 2 &&
    new Set(rows.map((x) => x?.started)).size === rows.length &&
    rows.every(
      (x) =>
        x &&
        Number.isSafeInteger(x.started) &&
        x.started > 0 &&
        x.started <= now &&
        ["waiting", "interrupted", "uncertain"].includes(x.kind),
    );
  const items = available
    ? rows
        .filter((x) => x.started >= since)
        .map(
          ({ started, kind }) =>
            d.returns?.find(
              (i) => i.started === started && i.kind === kind,
            ) ?? { started, kind, sent: false, snooze: 0, hidden: false },
        )
    : d.returns;
  if (
    d.returnsUnavailable === !available &&
    JSON.stringify(d.returns) === JSON.stringify(items)
  )
    return;
  d.returns = items;
  d.returnsUnavailable = !available;
  d.revision++;
}
const returnTitles = {
  waiting: "Still waiting for a delegated result",
  interrupted: "Return tracking stopped before confirmation",
  uncertain: "Result delivery could not be confirmed",
};
function candidates(d: Data, t: Task | null | undefined, now: number) {
  const list = d.items.map((i) => ({
    id: i.id,
    title: i.title,
    kind: i.kind,
    due: i.due,
    start: i.due - (i.lead ?? 24) * hour,
    track: i,
  }));
  const returns = (
    !d.returnsSince || !d.pin || d.returnsUnavailable || d.paused
      ? []
      : (d.returns ?? [])
  )
    .filter((i) => !i.hidden)
    .map((i) => ({
      id: "return:" + i.started + ":" + i.kind,
      kind: i.kind,
      title: returnTitles[i.kind],
      due: i.started,
      start: i.started + (i.kind === "waiting" ? hour / 4 : 0),
      track: i,
    }));
  const seen = d.seen;
  if (d.tasks && t && seen && seen.key === t.key && !seen.hidden) {
    const due = seen.since + (t.blocked ? 0 : day);
    const all = [
      ...list,
      ...returns,
      {
        id: "task:" + seen.key,
        kind: t.blocked ? "blocked" : "stalled",
        title: t.title,
        due,
        start: due,
        track: seen,
      },
    ];
    const priority = (i: (typeof all)[number]) =>
      i.kind === "blocked" ? 0 : i.due <= now ? 1 : 2;
    return all.sort((a, b) => priority(a) - priority(b) || a.due - b.due);
  }
  return [...returns, ...list].sort((a, b) => a.due - b.due);
}
export function view(
  d: Data | undefined,
  t: Task | null | undefined,
  now: number,
  message = "",
): State {
  return {
    enabled: !!d,
    revision: d?.revision ?? 0,
    paused: d?.paused ?? false,
    tasks: !!d?.tasks,
    goals: !!d?.goals,
    alerts: !!d?.pin,
    returns: !!d?.returnsSince,
    returnSource: !d?.returnsSince
      ? "Off"
      : d.paused
        ? "Paused"
        : d.returnsUnavailable
          ? "Unavailable"
          : "Connected",
    message,
    source: !d?.tasks
      ? "Off"
      : d.paused
        ? "Paused"
        : t === undefined
          ? "Unavailable"
          : t
            ? "Connected"
            : "No active task",
    items: !d
      ? []
      : candidates(d, t, now)
          .filter((i) => "due" in i.track || i.start <= now)
          .map((i) => ({
            id: i.id,
            title: i.title,
            kind: i.kind,
            due: new Date(i.due).toISOString(),
            ready: !d.paused && i.start <= now && i.track.snooze <= now,
            overdue: "due" in i.track && i.due <= now,
            review: new Date(Math.max(i.start, i.track.snooze)).toISOString(),
            overdueAlert: "due" in i.track && !!i.track.overdueAlert,
            snoozed: i.track.snooze > now,
          })),
  };
}
export function change(
  d: Data,
  c: Command,
  t: Task | null | undefined,
  now: number,
  pin?: string,
) {
  if (c.revision !== d.revision) return "Refresh before making another change.";
  switch (c.action) {
    case "pause":
      d.paused = true;
      break;
    case "resume":
      d.paused = false;
      break;
    case "goalsOn":
    case "goalsOff":
      d.goals = c.action === "goalsOn";
      break;
    case "tasksOn":
      d.tasks = true;
      break;
    case "tasksOff":
      d.tasks = false;
      delete d.seen;
      break;
    case "returnsOn":
      if (!d.pin || pin !== d.pin || d.paused || d.returnsSince)
        return "Enable alerts and a verified Telegram return source first.";
      d.returnsSince = now;
      break;
    case "returnsOff":
      disconnectReturns(d);
      break;
    case "alertsOn":
      if (!pin) return "Exactly one verified Telegram pairing is required.";
      if (d.pin !== pin) {
        disconnectReturns(d);
        d.pinnedAt = now;
      }
      if (d.pin !== pin) for (const i of d.items) i.overdueAlert = false;
      d.pin = pin;
      break;
    case "alertsOff":
      disconnectReturns(d);
      d.pin = "";
      delete d.pinnedAt;
      for (const i of d.items) i.overdueAlert = false;
      break;
    case "add": {
      const title = c.title?.trim();
      if (
        !title ||
        !c.topic ||
        !c.due ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.due) ||
        /[\x00-\x1f]|https?:|bearer\s|(?:token|secret|senha|password)\s*[:=]/i.test(
          title,
        )
      )
        return "Enter a short non-sensitive title and a date.";
      let due;
      try {
        due = Temporal.PlainDateTime.from(c.due).toZonedDateTime(
          zone,
        ).epochMilliseconds;
      } catch {
        return "Invalid date.";
      }
      if (due <= now || due > now + 366 * day)
        return "Choose a future date within one year.";
      if (d.items.length >= 12) return "Finish a follow-up first (limit: 12).";
      const fold = (s: string) => s.toLowerCase().replace(/\s+/g, " ");
      if (d.items.some((i) => fold(i.title) === fold(title)))
        return "Already tracking this title.";
      const lead = Number(c.lead ?? 24);
      if (![0, 4, 24, 48].includes(lead)) return "Invalid review window.";
      if (c.overdueAlert && (!d.pin || !lead))
        return "Enable alerts and choose an advance review first.";
      d.items.push({
        lead,
        overdueAlert: c.overdueAlert === true,
        id: randomUUID(),
        kind: c.topic,
        title,
        due,
        snooze: 0,
        sent: false,
      });
      break;
    }
    case "cancelExtra": {
      const item = d.items.find((i) => i.id === c.id);
      if (!item?.overdueAlert) return "No extra alert pending.";
      item.overdueAlert = false;
      break;
    }
    case "snooze":
    case "done":
    case "dismiss": {
      const item = candidates(d, t, now).find((i) => i.id === c.id);
      if (
        !item ||
        (c.action === "dismiss" && "due" in item.track) ||
        (c.action === "done" && !("due" in item.track))
      )
        return "No longer available.";
      if (c.action === "snooze") {
        if (d.paused || item.start > now || item.track.snooze > now)
          return "Not ready for review.";
        item.track.snooze =
          c.delay === "tomorrow"
            ? Temporal.Instant.fromEpochMilliseconds(now)
                .toZonedDateTimeISO(zone)
                .add({ days: 1 })
                .withPlainTime("09:00").epochMilliseconds
            : now + 4 * hour;
        item.track.sent = false;
      } else if ("hidden" in item.track) item.track.hidden = true;
      else d.items = d.items.filter((i) => i.id !== c.id);
      break;
    }
    default:
      return "No change.";
  }
  d.revision++;
  return "";
}
export function claim(
  d: Data,
  t: Task | null | undefined,
  pin: string,
  now: number,
) {
  if (d.paused || !pin || pin !== d.pin || now - d.last < 4 * hour) return 0;
  const h =
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone).hour;
  if (h < 8 || h >= 20) return 0;
  const ready = candidates(d, t, now).filter(
    (i) =>
      i.start <= now &&
      i.track.snooze <= now &&
      (!i.track.sent ||
        ("due" in i.track && i.track.overdueAlert && i.due <= now)),
  );
  if (ready.length) {
    for (const i of ready) {
      i.track.sent = true;
      // A first claim delayed past the deadline consumes both stages at once.
      if ("due" in i.track && now >= i.due) i.track.overdueAlert = false;
    }
    d.last = now;
    d.revision++;
  }
  return ready.length;
}
