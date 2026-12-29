import { modeLabel, windowLabel } from "./approvals.ts";
import { usageStatus } from "./usage.ts";
import { modelPage } from "./models.ts";
import type { BridgeConfig, Checkpoint, Pi, Transport } from "./bridge.ts";
import { agendaAvailable, ask } from "./agenda.ts";
import { inboxBus, inboxMenu } from "./inbox.ts";
import { availability } from "./availability.ts";
import { quiet } from "./options.ts";
export type Button = { text: string; callback_data: string };
type Reminder = {
  id: number;
  body: string;
  mode: string;
  zone: string;
  due: number;
  clock: string;
  paused: number;
  remaining?: number;
  target?: string | null;
  revision?: number;
  budget?: number;
  expires?: number;
};
const tabs = ["Active", "Paused", "Pending"];
const edits = ["edit", "shift", "saveTime"];
const activations = ["enable", "isolate", "watch"];
const changes = [...edits, ...activations, "pause", "resume", "confirm"];
const cronPages = [
  ...tabs,
  ...changes,
  "crons",
  "history",
  "detail",
  "clearReports",
  "forgetReports",
  "delete",
];
const localTime = (r: Reminder) =>
  new Date(r.due).toLocaleString("en-GB", { timeZone: r.zone });
function group(r: Reminder) {
  return !r.paused
    ? "Active"
    : r.remaining && !r.revision
      ? "Pending"
      : "Paused";
}
function shifted(r: Reminder, minutes: number) {
  if (r.remaining || ![-60, -30, 30, 60].includes(minutes)) return;
  if (r.mode === "em")
    return Temporal.Instant.fromEpochMilliseconds(r.due)
      .add({ minutes })
      .toZonedDateTimeISO(r.zone)
      .toPlainDateTime()
      .toString({ smallestUnit: "minute" });
  const time = Temporal.PlainTime.from(r.clock)
    .add({ minutes })
    .toString({ smallestUnit: "minute" });
  return (
    (r.mode === "diario" ? "daily" : r.mode === "uteis" ? "weekdays" : r.mode) +
    " " +
    time
  );
}
const panels = new WeakMap<
  Transport,
  {
    id: number;
    until: number;
    actions: Map<string, string>;
    main?: string;
    snapshot?: string;
  }
>();
const back = "← Menu";
export async function panel(
  c: BridgeConfig,
  pi: Pi,
  api: Transport,
  state: Checkpoint,
  route: string,
  now: number,
  messageId?: number,
) {
  const previous = panels.get(api);
  if (messageId !== undefined) {
    const action = previous?.actions.get(route);
    if (
      !previous ||
      previous.id !== messageId ||
      previous.until <= now ||
      !action
    ) {
      await api.send("Menu expired. Open /menu again.", true);
      return;
    }
    route = action;
    panels.delete(api);
    if (route === "close") {
      await api.closeMenu?.(messageId);
      return;
    }
  }
  const actions = new Map<string, string>();
  const rows: Button[][] = [];
  const row = (...items: [string, string][]) =>
    rows.push(
      items.map(([text, action]) => {
        const callback_data = "m:" + crypto.randomUUID();
        actions.set(callback_data, action);
        return { text, callback_data };
      }),
    );
  let text = "Pi Roam",
    snapshot: string | undefined,
    reviewedMain: string | undefined;
  const muted = state.muted === true;
  const [page, value, param, origin, start] = route.split(":");
  const id = Number(value);
  const available = () => agendaAvailable(c);
  if (/^(model|thinking|select)(\||$)/.test(route)) {
    text = await modelPage(pi, route, row);
  } else if (page === "tools") {
    text += " · Tools";
    if (await available()) row(["Crons", "crons"]);
    if (
      inboxBus.hasSubscribers &&
      (await inboxMenu(c, pi, api, await pi.main().catch(() => undefined)))
    )
      row(["Bot Inbox", "inbox"]);
    row(["Notifications", "notifications"]);
    row([back, "menu"]);
  } else if (page === "notifications" || page === "quiet" || page === "sound") {
    text += ` · Notifications\n\nSound: ${muted ? "Off" : "On"}${quiet(c, now) ? " · Quiet hours" : ""}`;
    row(muted ? ["Enable sound", "sound"] : ["Mute", "quiet"]);
    row(["← Tools", "tools"]);
  } else if (page === "status") {
    const connected = await pi.main().then(
      () => true,
      () => false,
    );
    text += ` · Status\n\n${connected ? "Connected" : "Session unavailable"}\nLast delivery: ${state.delivery ?? "—"}\nSound: ${muted || quiet(c, now) ? "Off" : "On"}\nMedia: ${c.media ? "On" : "Off"}\nZIP: ${c.zip ? "On" : "Off"}\nSubagent follow-ups: ${c.followups ? "On" : "Off"}\nPublic updates: ${c.commentary && c.progress !== false ? "On" : "Off"}${c.commentary && state.updates ? " · last batch confirmed: " + state.updates.confirmed + "/" + state.updates.reserved : ""}\nExtended rounds: ${c.followupRounds ? "On" : "Off"}\nReturn watch: ${state.watching ? "Pending" : "None"}\nLast return issue: ${state.issue?.kind ?? "—"}\nScheduler: ${(await available()) ? "On" : "Off"}`;
    if (connected && c.usage !== false)
      text += await usageStatus(pi, c.session);
    row(["Refresh", "status"]);
    row([back, "menu"]);
  } else if (page === "help") {
    text += " · Help\n\nSend a message to chat. Manage notifications in Tools.";
    if (await available())
      text +=
        "\n\nAsk in your own language: “Remind me in 15 minutes to take a break.” Review reminders and proposed AI tasks in Tools → Crons.";
    row([back, "menu"]);
  } else if (page === "file") {
    const main = await pi.main().catch(() => undefined);
    text +=
      main && (await api.file?.(main))
        ? " · File sent"
        : " · No recent reply available.";
    row(["← Tools", "tools"]);
  } else if (page === "inbox") {
    const allowed = await pi.main().catch(() => undefined);
    text = "Requires Pi Bot Inbox and the Bot Inbox app in Executor via MCP.";
    try {
      const bot =
        messageId !== undefined &&
        previous &&
        (await inboxMenu(c, pi, api, allowed));
      if (bot && route === "inbox") {
        const review = await bot.inbox.review(bot.link);
        if (
          (await bot.link.main()) === allowed &&
          (await bot.inbox.available(c.session))
        ) {
          text = review.text;
          reviewedMain = allowed;
          const { token, active } = review;
          if (
            typeof token === "string" &&
            token &&
            typeof active === "boolean"
          ) {
            snapshot = token;
            if (active) {
              if (review.toggle === "reply")
                row(["Enable replies", "inbox:reply"]);
              if (review.toggle === "summary")
                row(["Summaries only", "inbox:summary"]);
              row(["Stop inbox watch", "inbox:off"]);
            } else
              row(
                ["Alerts only", "inbox:notice"],
                [
                  review.toggle === "reply"
                    ? "Watch & reply"
                    : "Enable + agent",
                  "inbox:agent",
                ],
              );
          }
          if (bot.inbox.watchState) row(["Availability", "inbox:availability"]);
        }
      } else if (
        bot &&
        allowed &&
        previous.main === allowed &&
        route === "inbox:availability"
      ) {
        const listing = await availability(bot, allowed, () =>
          inboxMenu(c, pi, api, allowed),
        );
        if (listing) {
          text = listing;
          reviewedMain = allowed;
          row(["Refresh", "inbox:availability"]);
        }
      } else if (
        bot &&
        previous.snapshot &&
        previous.main === allowed &&
        route === "inbox:" + value &&
        (value === "off" ||
          value === "notice" ||
          value === "agent" ||
          value === "reply" ||
          value === "summary")
      ) {
        text = await bot.inbox.change(bot.link, previous.snapshot, value);
      }
    } catch {
      // Do not expose connector errors or review tokens.
    }
    row(["← Tools", "tools"]);
  } else if (cronPages.includes(page)) {
    const allowed = await pi.main().catch(() => undefined);
    const items: Reminder[] | undefined =
      allowed && (await available()) ? ask(c, { op: "rows" }) : undefined;
    const item = items?.find((x) => x.id === id);
    const link = (action: string, n = 0) =>
      [action, id || 0, n, origin, start].join(":");
    const separate = () =>
      pi.launch && ask(c, { op: "due", features: true }) === "isolated-v1";
    const delivery = () =>
      pi.launch &&
      ask(c, { op: "due", features: "delivery-v1" }) === "delivery-v1";
    const manage = (action: string) =>
      ask(c, { op: "manage", input: { action, id } });
    if (!items) {
      text += " · Crons unavailable";
      row([back, "menu"]);
    } else if (page === "clearReports") {
      text +=
        " · Remove pending report context? This leaves Telegram and Pi history intact.";
      row(["Clear context", "forgetReports"], ["Cancel", "crons"]);
    } else if (page === "forgetReports") {
      text +=
        ask(c, { op: "clearReports" }) !== undefined
          ? " · Report context cleared."
          : " · Unavailable";
      row(["← Crons", "crons"]);
    } else if (page === "crons") {
      text +=
        " · Crons" +
        (items.length ? "" : "\n\nNo reminders. Ask me to set one in chat.");
      const groups = Object.groupBy(items, group);
      const tab = (name: ReturnType<typeof group>): [string, string] => [
        name + " · " + (groups[name]?.length ?? 0),
        name,
      ];
      row(tab("Active"), tab("Paused"));
      row(tab("Pending"), ["History", "history"]);
      if (ask(c, { op: "due", features: true }) === "isolated-v1")
        row(["Clear report context", "clearReports"]);
      row(["← Tools", "tools"]);
    } else if (tabs.includes(page)) {
      const list = items.filter((r) => group(r) === page),
        offset = id || 0;
      text += " · Crons · " + page + " (" + list.length + ")";
      if (!list.length) text += "\n\nNothing here.";
      if (page === "Pending" && list.length)
        text += "\n\nReview each AI task before activation.";
      for (const r of list.slice(offset, offset + 6)) {
        const preview = Array.from(r.body.replace(/\s+/g, " "))
          .slice(0, 34)
          .join("");
        row([
          `#${r.id}${r.remaining ? " · AI" : ""} · ${preview}`,
          `detail:${r.id}:0:${page}:${offset}`,
        ]);
      }
      if (offset) row(["← Previous", page + ":" + (offset - 6)]);
      if (list.length > offset + 6) row(["Next →", page + ":" + (offset + 6)]);
      row(["← Crons", "crons"]);
    } else if (page === "history") {
      const offset = Number(param) || 0;
      const events: { id: number; at: number; status: string }[] | undefined =
        ask(c, { op: "rows", history: true, id: id || undefined })?.events;
      text += " · History" + (id ? " · #" + id : "") + "\n\n";
      if (!events)
        text += id
          ? "Per-item history requires Scheduler 0.5."
          : manage("history");
      else if (!events.length) text += "No runs yet.";
      else {
        const labels: Record<string, string> = {
          enviado: "sent",
          falha: "failed",
          incerto: "unknown",
          claimed: "claimed · outcome unknown",
          answered: "AI answered",
        };
        text +=
          "Recorded · America/Sao_Paulo\n" +
          events
            .slice(offset, offset + 8)
            .map((h) => {
              const date = new Date(h.at).toLocaleString("en-GB", {
                timeZone: "America/Sao_Paulo",
                dateStyle: "short",
                timeStyle: "short",
              });
              return `#${h.id} · ${date} · ${labels[h.status] ?? h.status}`;
            })
            .join("\n");
        if (offset) row(["← Previous", link("history", offset - 8)]);
        if (events.length > offset + 8)
          row(["Next →", link("history", offset + 8)]);
      }
      if (item) row(["← Cron #" + id, link("detail")]);
      else row(["← Crons", "crons"]);
    } else if (
      !item ||
      (changes.includes(page) && previous?.snapshot !== JSON.stringify(item))
    ) {
      text += " · Reminder changed or removed.";
      row(["← Crons", "crons"]);
    } else if (edits.includes(page)) {
      snapshot = JSON.stringify(item);
      const minutes = Number(param),
        when = shifted(item, minutes);
      text += " · Edit #" + id + "\n\n";
      if (item.remaining)
        text +=
          "AI changes require a new approval. Delete this task and ask for a replacement in chat.";
      else if (page === "edit") {
        const once = item.mode === "em";
        const time = once ? localTime(item) : item.clock;
        const field = once
          ? "scheduled time"
          : "clock time on the same weekdays";
        text += `${time} · ${item.zone}\nChange the ${field}. For other changes, ask in chat using #${id}.`;
        const adjust = (n: number): [string, string] => [
          (n > 0 ? "+" : "") + n + " min",
          link("shift", n),
        ];
        row(adjust(-60), adjust(-30));
        row(adjust(30), adjust(60));
      } else if (!when) text += "Invalid change.";
      else if (page === "shift") {
        text += `${item.body}\n\nNew schedule: ${when} · ${item.zone}${item.paused ? " · stays paused" : ""}`;
        row(["Save", link("saveTime", minutes)]);
      } else
        text +=
          ask(c, { op: "manage", input: { action: "update", id, when } }) ??
          "Unavailable";
      row(["← Cron #" + id, link("detail")]);
    } else if (page === "confirm") {
      text += " · " + manage("delete");
      row(["← Crons", "crons"]);
    } else if (page === "delete") {
      snapshot = JSON.stringify(item);
      text += ` · Delete #${id}?\n\n${item.body}`;
      row(["Delete", `confirm:${id}`], ["Cancel", link("detail")]);
    } else if (activations.includes(page)) {
      const watch = page === "watch";
      const state = await pi.taskState?.().catch(() => undefined);
      const ok =
        state &&
        state.main === allowed &&
        state.main === previous?.main &&
        (await available()) &&
        watch === (item.mode === "delivery-v1") &&
        (!watch || delivery()) &&
        (page !== "isolate" || separate()) &&
        ask(c, {
          op: "enableTask",
          isolated: page === "isolate" || watch,
          predicate: watch ? "delivery-v1" : undefined,
          window: item.mode === "window",
          id,
          target: state.main,
          snapshot: JSON.stringify(item),
        });
      if (!ok) {
        text += " · Not enabled. Check the private session, time and task.";
        row(["← Crons", "crons"]);
      } else {
        text += " · AI task #" + id + " enabled.";
        row(["View task", "detail:" + id], ["← Crons", "crons"]);
      }
    } else {
      if (page === "pause" || page === "resume") manage(page);
      const r: Reminder = ask(c, { op: "rows" }).find(
        (x: Reminder) => x.id === id,
      );
      snapshot = JSON.stringify(r);
      const when =
        r.mode === "window" || r.mode === "delivery-v1"
          ? windowLabel(r.clock)
          : modeLabel(r.mode) + " " + r.clock;
      text += ` · Cron #${id}\n\n${r.body}\n\n${when} · ${r.zone}\n${r.paused ? group(r) : "Next: " + localTime(r)}`;
      if (r.mode === "delivery-v1" && r.expires && r.budget) {
        text += `\n${r.remaining} checks left · at most ${r.budget} AI turns. Expires ${new Date(r.expires).toISOString()}\n\nOnly new failed reminders or uncertain AI deliveries in this private pairing. No match: no AI or message. On a match: one fresh tool-free diagnostic using up to eight cron IDs, statuses and times. Sends here; may incur charges. No retries or report context.`;
        if (!r.paused) row(["Pause", "pause:" + id]);
        else if (r.due <= now)
          text += "\nFirst slot passed. Delete and propose again.";
        else if (
          delivery() &&
          (await pi.taskState?.().catch(() => undefined))?.main === allowed
        ) {
          reviewedMain = allowed;
          text += "\nFirst check: " + new Date(r.due).toISOString();
          row(["Enable delivery watch", "watch:" + id]);
        }
      } else if (r.remaining) {
        text += "\nAI · " + r.remaining + " run(s) left";
        if (r.paused) {
          reviewedMain = allowed;
          text +=
            "\nScheduled: " +
            localTime(r) +
            "\nUses the session model and tools. Nothing to report: history only. May incur charges.";
          if (separate()) {
            text +=
              (r.mode === "window"
                ? "\nSeparate only:"
                : "\nMain: runs in this chat. Separate:") +
              " fresh conversation each run, shared tools and workspace. With linked Pi Memory, up to 3 confirmed reports (24h) go to your next private message in this session.";
            row(["Enable separate + context", "isolate:" + id]);
          }
          if (r.mode !== "window") row(["Enable AI task", "enable:" + id]);
        } else {
          text += r.target?.startsWith("isolated:")
            ? " · Separate + context"
            : " · Main";
          row(["Pause", "pause:" + id]);
        }
      } else if (r.mode !== "em")
        row(r.paused ? ["Resume", `resume:${id}`] : ["Pause", `pause:${id}`]);
      const tab = group(r),
        offset = tab === origin ? Number(start) || 0 : 0;
      const action = (name: string) => [name, id, 0, tab, offset].join(":");
      row(["Edit", action("edit")], ["History", action("history")]);
      row(["Delete", action("delete")]);
      row(["← " + tab, tab + ":" + offset]);
    }
  } else {
    if (pi.models) row(["Model", "model"], ["Thinking", "thinking"]);
    row(["Tools", "tools"]);
    row(["Status", "status"], ["Help", "help"]);
  }
  row(["Close", "close"]);
  if (!api.controls) {
    await api.send(text, true);
    return;
  }
  const sent = await api.controls(text, rows, messageId);
  if (sent)
    panels.set(api, {
      id: sent,
      actions,
      main: reviewedMain,
      until: now + 900000,
      snapshot,
    });
}
export function menuAction(
  api: Transport,
  id: number,
  token: string,
  now: number,
) {
  const p = panels.get(api);
  return p && p.id === id && p.until > now ? p.actions.get(token) : undefined;
}
