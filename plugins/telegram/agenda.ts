import { channel } from "node:diagnostics_channel";
import { setTimeout as sleep } from "node:timers/promises";
import { quiet } from "./options.ts";
import type { BridgeConfig, Pi, Transport, Checkpoint } from "./bridge.ts";
const bus = channel("forge.scheduler.telegram.v1");
export function ask(c: BridgeConfig, data: object) {
  const scope = JSON.stringify([
    c.session,
    c.person,
    c.token.split(":")[0],
    c.user,
    c.topic ?? 0,
  ]);
  const q = { scope, ...data, result: undefined as any };
  bus.publish(q);
  return q.result;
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
  return ask(c, { op: "command", request, text }) ?? "Scheduler unavailable.";
}
export async function deliver(
  c: BridgeConfig,
  pi: Pi,
  api: Transport,
  read: () => Promise<Checkpoint>,
  signal: AbortSignal,
) {
  if (!bus.hasSubscribers || !ask(c, { op: "due" })) return;
  await pi.main();
  const state = await read();
  if (signal.aborted) return;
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
) {
  const bindings = channel("forge.telegram.scheduler.v1");
  const bind = (q: any) => {
    if (q.session !== c.session || signal.aborted) return;
    q.call = async (input: object) => {
      try {
        await pi.main();
      } catch {
        return "Session unavailable.";
      }
      if (signal.aborted) return "Pairing changed.";
      return ask(c, { op: "manage", input }) ?? "Scheduler unavailable.";
    };
  };
  bindings.subscribe(bind);
  try {
    while (!signal.aborted) {
      try {
        await deliver(c, pi, api, read, signal);
      } catch {
        if (!signal.aborted) console.warn("Telegram: reminder unavailable");
      }
      await sleep(5000, undefined, { signal }).catch(() => {});
    }
  } finally {
    bindings.unsubscribe(bind);
  }
}
