import { usageStatus } from "./usage.ts";
import { modelPage } from "./models.ts";
import type { BridgeConfig, Checkpoint, Pi, Transport } from "./bridge.ts";
import { ask } from "./agenda.ts";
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
};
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
  const [page, value] = route.split(":");
  const id = Number(value);
  const available = () => ask(c, { op: "due" }) !== undefined;
  if (/^(model|thinking|select)(\||$)/.test(route)) {
    text = await modelPage(pi, route, row);
  } else if (page === "tools") {
    text += " · Tools";
    if (available()) row(["Crons", "crons"]);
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
    text += ` · Status\n\n${connected ? "Connected" : "Session unavailable"}\nLast delivery: ${state.delivery ?? "—"}\nSound: ${muted || quiet(c, now) ? "Off" : "On"}\nAttachments: ${c.media ? "On" : "Off"}\nScheduler: ${available() ? "On" : "Off"}`;
    if (connected) text += await usageStatus(pi);
    row(["Refresh", "status"]);
    row([back, "menu"]);
  } else if (page === "help") {
    text += " · Help\n\nSend a message to chat. Manage notifications in Tools.";
    if (available())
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
  } else if (
    [
      "crons",
      "history",
      "detail",
      "enable",
      "isolate",
      "clearReports",
      "forgetReports",
      "pause",
      "resume",
      "delete",
      "confirm",
    ].includes(page)
  ) {
    const allowed = await pi.main().catch(() => undefined);
    const items: Reminder[] | undefined = allowed
      ? ask(c, { op: "rows" })
      : undefined;
    const item = items?.find((x) => x.id === id);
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
      const offset = id || 0;
      text +=
        " · Crons\n\n" +
        (items.length
          ? `${items.filter((x) => !x.paused).length} active · ${items.filter((x) => x.paused).length} paused`
          : "No reminders. Ask me to set one in chat.");
      for (const r of items.slice(offset, offset + 6))
        row([
          `${r.paused ? "○" : "●"} ${r.remaining ? "AI · " : ""} ${r.body.replace(/\s+/g, " ").slice(0, 38)}`,
          `detail:${r.id}`,
        ]);
      if (offset) row(["← Previous", `crons:${offset - 6}`]);
      if (items.length > offset + 6) row(["Next →", `crons:${offset + 6}`]);
      row(["History", "history"]);
      if (ask(c, { op: "due", features: true }) === "isolated-v1")
        row(["Clear report context", "clearReports"]);
      row(["← Tools", "tools"]);
    } else if (page === "history") {
      text += " · History\n\n" + manage("history");
      row(["← Crons", "crons"]);
    } else if (
      !item ||
      (["pause", "resume", "confirm", "enable", "isolate"].includes(page) &&
        previous?.snapshot !== JSON.stringify(item))
    ) {
      text += " · Reminder changed or removed.";
      row(["← Crons", "crons"]);
    } else if (page === "confirm") {
      text += " · " + manage("delete");
      row(["← Crons", "crons"]);
    } else if (page === "delete") {
      snapshot = JSON.stringify(item);
      text += ` · Delete #${id}?\n\n${item.body}`;
      row(["Delete", `confirm:${id}`], ["Cancel", `detail:${id}`]);
    } else {
      if (page === "enable" || page === "isolate") {
        const state = await pi.taskState?.().catch(() => undefined);
        const ok =
          state &&
          state.main === allowed &&
          state.main === previous?.main &&
          (page !== "isolate" ||
            (pi.launch &&
              ask(c, { op: "due", features: true }) === "isolated-v1")) &&
          ask(c, {
            op: "enableTask",
            isolated: page === "isolate",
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
        const mode =
          r.mode === "em"
            ? "Once"
            : r.mode === "diario"
              ? "Daily"
              : r.mode === "uteis"
                ? "Weekdays"
                : r.mode.toUpperCase();
        text += ` · Cron #${id}\n\n${r.body}\n\n${mode} ${r.clock} · ${r.zone}\n${r.paused ? "Paused" : "Next: " + new Date(r.due).toLocaleString("en-GB", { timeZone: r.zone })}`;
        if (r.remaining) {
          text += "\nAI · " + r.remaining + " run(s) left";
          if (r.paused) {
            reviewedMain = allowed;
            text +=
              "\nScheduled: " +
              new Date(r.due).toLocaleString("en-GB", { timeZone: r.zone }) +
              "\nUses the session model and tools. Results go to this chat. May incur charges.";
            if (
              pi.launch &&
              ask(c, { op: "due", features: true }) === "isolated-v1"
            ) {
              text +=
                "\nMain: runs in this chat. Separate: fresh conversation each run, shared tools and workspace. With linked Pi Memory, up to 3 confirmed reports (24h) go to your next private message in this session.";
              row(["Enable separate + context", "isolate:" + id]);
            }
            row(["Enable AI task", "enable:" + id]);
          } else {
            text += r.target?.startsWith("isolated:")
              ? " · Separate + context"
              : " · Main";
            row(["Pause", "pause:" + id]);
          }
        } else if (r.mode !== "em")
          row(r.paused ? ["Resume", `resume:${id}`] : ["Pause", `pause:${id}`]);
        row(["Delete", `delete:${id}`]);
        row(["← Crons", "crons"]);
      }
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
