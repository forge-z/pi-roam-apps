import { randomUUID } from "node:crypto";
import type { Pi, Request } from "./bridge.ts";

const trackingMinutes = 30;

// One scheduled turn per binding. Observe it on the existing reminder tick;
// never block polling for the whole run and never resend an ambiguous claim.
export function taskTick(
  pi: Pi,
  ask: (data: object) => any,
  notify: (text: string) => Promise<void>,
  signal: AbortSignal,
) {
  let running: { request: Request; ticket: number; id: number } | undefined;
  return async (now = Date.now()) => {
    if (signal.aborted || !pi.taskState) return;
    if (!running && !ask({ op: "due", task: true })) return;
    const state = await pi.taskState();
    if (signal.aborted) return;
    const finish = async (status: string, message?: string) => {
      const run = running!;
      running = undefined;
      if (
        !signal.aborted &&
        ask({ op: "finish", ticket: run.ticket, status }) &&
        message
      ) {
        try {
          await notify(`AI task #${run.id} · ${message}`);
        } catch {
          ask({
            op: "finish",
            ticket: run.ticket,
            status: "delivery uncertain",
          });
        }
      }
    };
    if (running) {
      const { request } = running;
      if (state.main !== request.conversation) return finish("session changed");
      if (now - request.started >= trackingMinutes * 60_000)
        return finish(
          "unconfirmed",
          `No confirmed answer after ${trackingMinutes} minutes. Check Pi Roam.`,
        );
      const result = await pi.inspect(request);
      if (result.kind === "wait") return;
      if (result.kind !== "reply" || !result.text.trim())
        return finish("unconfirmed", "No matching answer. Check Pi Roam.");
      return finish("answered", "Result\n\n" + result.text);
    }
    if (!state.idle) return;
    const item = ask({ op: "claimTask", target: state.main });
    if (!item) return;
    if (item.skip) {
      await notify(
        `AI task #${item.id} · Skipped. Check the schedule or session.`,
      );
      return;
    }
    const id = randomUUID();
    const request = {
      conversation: state.main,
      id,
      tag: `Scheduled task #${item.id} ${id}`,
      started: now,
      task: true as const,
    };
    running = { request, ticket: item.ticket, id: item.id };
    try {
      await pi.send({
        ...request,
        text: `Scheduled task #${item.id}. Return a concise result to the paired private Telegram chat. Keep existing approval rules. Do not schedule follow-ups or perform sensitive actions without separate approval.\n\n${item.prompt}`,
      });
    } catch {
      await finish(
        "unconfirmed",
        "Start not confirmed. Check Pi Roam before retrying.",
      );
    }
  };
}
