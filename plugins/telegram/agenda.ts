import { offerGoals } from "./goals.ts";
import { offerReview } from "./approvals.ts";
import { offerProactive } from "./proactive.ts";
import { readReports, taskTick } from "./tasks.ts";
import { createHash } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { setTimeout as sleep } from "node:timers/promises";
import { quiet } from "./options.ts";
import type { BridgeConfig, Pi, Transport, Checkpoint } from "./bridge.ts";
const bus = channel("forge.scheduler.telegram.v1");
function bindingScope(c: BridgeConfig) {
  return JSON.stringify([
    c.session,
    c.person,
    c.token.split(":")[0],
    c.user,
    c.topic ?? 0,
  ]);
}
export function ask(c: BridgeConfig, data: object) {
  const q = { scope: bindingScope(c), ...data, result: undefined as any };
  bus.publish(q);
  return q.result;
}
// Check new management requests only, not previously authorized deliveries.
// Older bridges only know the harmless due probe. Never send an unknown operation.
export async function agendaAvailable(c: BridgeConfig) {
  const q: {
    scope: string;
    op: "due";
    access?: (session: string) => Promise<boolean>;
    result?: unknown;
  } = { scope: bindingScope(c), op: "due" };
  bus.publish(q);
  return (
    q.result !== undefined &&
    (!q.access || (await q.access(c.session).catch(() => false)))
  );
}
export async function agendaCommand(
  c: BridgeConfig,
  pi: Pi,
  request: number,
  text: string,
) {
  if (!bus.hasSubscribers) return "Scheduler inactive.";
  try {
    await pi.main();
  } catch {
    return "Session unavailable.";
  }
  if (!(await agendaAvailable(c))) return "Scheduler unavailable.";
  return ask(c, { op: "command", request, text }) ?? "Scheduler unavailable.";
}
export async function deliver(
  c: BridgeConfig,
  pi: Pi,
  api: Transport,
  read: () => Promise<Checkpoint>,
  signal: AbortSignal,
  verified = () => true,
) {
  if (c.disabled || signal.aborted || !verified()) return;
  if (!bus.hasSubscribers || !ask(c, { op: "due" })) return;
  await pi.main();
  const state = await read();
  if (signal.aborted || !verified()) return;
  const item = ask(c, { op: "claim" });
  if (!item) return;
  let ok = false;
  try {
    await api.send(item.text, !!state.muted || quiet(c, Date.now()));
    ok = true;
  } finally {
    ask(c, { op: "finish", ticket: item.ticket, ok });
  }
}
export async function reminders(
  c: BridgeConfig,
  pi: Pi,
  api: Transport,
  read: () => Promise<Checkpoint>,
  signal: AbortSignal,
  verified = () => true,
) {
  if (c.disabled) return;
  const bindings = channel("forge.telegram.scheduler.v1");
  const bind = (q: any) => {
    if (q.session !== c.session || !verified() || signal.aborted) return;
    q.call = async (input: { action?: string; language?: string }) => {
      const live = () => verified() && !signal.aborted;
      let main: string;
      try {
        main = await pi.main();
        if (
          (input.action === "propose" || input.action === "watch") &&
          (await pi.taskState?.())?.main !== main
        )
          return "Private session required.";
      } catch {
        return "Session unavailable.";
      }
      if (!(await agendaAvailable(c))) return "Scheduler unavailable.";
      if (!live()) return "Pairing changed.";
      const receipt: { id?: number } = {};
      const status =
        ask(c, { op: "manage", input, receipt }) ?? "Scheduler unavailable.";
      if (input.action === "propose" && receipt.id) {
        const shown = await offerReview(
          api,
          (data) => ask(c, data),
          main,
          receipt.id,
          !input.language || /^pt/i.test(input.language),
          live,
          !!pi.launch,
        ).catch(() => false);
        if (shown)
          return (
            "Pending AI task #" +
            receipt.id +
            ". Not active. Telegram review sent. Await owner action; do not ask again."
          );
      }
      return status;
    };
  };
  const accounts = channel("forge.telegram.private-memory.v1");
  const account = (q: any) => {
    const live = () => c.memory && verified() && !signal.aborted;
    if (
      !live() ||
      !pi.privateMain ||
      q?.session !== c.session ||
      q.person !== c.person ||
      !Array.isArray(q.offers)
    )
      return;
    q.offers.push({
      pin: c.token.split(":")[0] + ":" + c.user,
      binding: String(c.topic ?? 0),
      check: async () => {
        const main = await pi.privateMain!();
        return live() ? main : "";
      },
    });
  };
  accounts.subscribe(account);
  const reports = channel("forge.telegram.reports.v1");
  const reader = (q: any) => {
    if (
      signal.aborted ||
      !verified() ||
      !c.memory ||
      q?.session !== c.session ||
      q.person !== c.person ||
      q.pin !== c.token.split(":")[0] + ":" + c.user ||
      !Array.isArray(q.offers)
    )
      return;
    q.offers.push(() =>
      readReports(
        q,
        pi,
        (data) => ask(c, data),
        () => verified() && !signal.aborted,
      ),
    );
  };
  reports.subscribe(reader);
  const alerts = channel("forge.exa.telegram.v1");
  const target = createHash("sha256").update(bindingScope(c)).digest("hex");
  const offer = (q: any) => {
    if (
      signal.aborted ||
      !verified() ||
      q?.person !== c.person ||
      q.session !== c.session ||
      !Array.isArray(q.offers)
    )
      return;
    q.offers.push({
      target,
      send: async (count: number, failed: boolean) => {
        await pi.main();
        const state = await read();
        if (signal.aborted || !verified()) return;
        const message = failed
          ? "Exa · Monitor run failed."
          : "Exa · " + count + " new result" + (count === 1 ? "" : "s") + ".";
        await api.send(
          message + " Open Exa → Monitors.",
          !!state.muted || quiet(c, Date.now()),
        );
      },
    });
  };
  const tick = taskTick(
    pi,
    (data) =>
      !c.memory && "op" in data && data.op === "report"
        ? undefined
        : ask(c, data),
    async (text) => {
      const state = await read();
      if (signal.aborted || !verified()) throw Error("Unavailable");
      await api.send(text, !!state.muted || quiet(c, Date.now()));
    },
    signal,
    verified,
  );
  alerts.subscribe(offer);
  const stopGoals = offerGoals(c, target, pi, api, read, signal, verified);
  const stopProactive = offerProactive(
    c,
    target,
    pi,
    api,
    read,
    signal,
    verified,
  );
  bindings.subscribe(bind);
  try {
    while (!signal.aborted) {
      try {
        await deliver(c, pi, api, read, signal, verified);
        if (verified() && bus.hasSubscribers) await tick();
      } catch {
        if (!signal.aborted) console.warn("Telegram: reminder unavailable");
      }
      await sleep(5000, undefined, { signal }).catch(() => {});
    }
  } finally {
    accounts.unsubscribe(account);
    reports.unsubscribe(reader);
    alerts.unsubscribe(offer);
    stopGoals();
    stopProactive();
    bindings.unsubscribe(bind);
  }
}
