import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { telegram } from "./plugin.ts";
import type { Pulse } from "./contract.ts";

type Entry = NonNullable<Parameters<typeof AssistantEntry.is>[0]>;
// Only fixed categories may cross the worker boundary. Never copy output,
// model reasoning, commands, arguments, binding identifiers or raw assistant text.
function stage(line: string): Pulse["stage"] {
  const s = line.trim().replace(/^(?:📍|✅|🔄)\s*/u, "");
  if (
    /^(?:PR #\d{1,7} (?:publicado|aberto|opened|published)|(?:Publiquei|Abri) o PR #\d{1,7}|(?:Published|Opened) PR #\d{1,7})(?:[.!]|$)/iu.test(
      s,
    )
  )
    return "pr";
  if (
    /^(?:Aguardando (?:sua |seu )?(?:aprovação|confirmação|merge)|Waiting for (?:your )?(?:approval|confirmation|merge))[.!]?$/iu.test(
      s,
    )
  )
    return "review";
  if (
    /^(?:Estou (?:rodando|executando) (?:os |a suíte de )?testes|Executando (?:os )?testes|Running (?:the )?tests)(?:[.!…]|$)/iu.test(
      s,
    )
  )
    return "tests";
  return "none";
}
export function summarize(entries: readonly Entry[], tag: string): Pulse {
  const no: Pulse = {
    matched: false,
    tools: 0,
    reads: 0,
    changes: 0,
    pr: 0,
    errors: 0,
    stage: "none",
    event: 0,
  };
  const p: Pulse = { ...no, matched: true };
  if (!/^Telegram \d+\/\d+(?: @[^ ]+)?$/.test(tag)) return no;
  for (const entry of entries) {
    if (CompactionEntry.is(entry)) continue;
    const who = inputAuthor(entry);
    if (who)
      return who.kind === "plugin" &&
        who.plugin === telegram.name &&
        who.name === tag
        ? p
        : no;
    const msg = entry.model?.[0];
    if (ResetEntry.is(entry) || msg?.role === "user") return no;
    if (ToolResultEntry.is(entry) && msg?.role === "toolResult") {
      p.tools++;
      if (msg.isError) p.errors++;
      else if (msg.toolName === "read") p.reads++;
      else if (msg.toolName === "edit" || msg.toolName === "write") p.changes++;
    }
    if (AssistantEntry.is(entry) && msg?.role === "assistant") {
      if (msg.stopReason !== "toolUse") return no;
      if (!p.event)
        for (const part of msg.content) {
          if (part.type !== "text" || part.text.length > 500) continue;
          const status = stage(part.text);
          if (status !== "none") {
            p.stage = status;
            if (status === "pr")
              p.pr = Number(/#(\d{1,7})/.exec(part.text)?.[1] ?? 0);
            p.event = Number(entry.id);
            break;
          }
        }
    }
  }
  return no;
}
export const minute = 60000;
export function notice(
  p: Pulse,
  elapsed: number,
  pt: boolean,
  milestone: boolean,
) {
  const mins = Math.floor(elapsed / minute);
  if (milestone) {
    if (p.stage === "pr")
      return pt
        ? `🔔 O agente informou que publicou o PR #${p.pr}. Confira antes de aprovar.`
        : `🔔 The agent reported opening PR #${p.pr}. Review before approving.`;
    if (p.stage === "review")
      return pt
        ? "🔔 O agente aguarda sua confirmação."
        : "🔔 The agent is waiting for your confirmation.";
    if (p.stage === "tests")
      return pt
        ? "🔄 O agente está executando testes."
        : "🔄 The agent is running tests.";
  }
  const elapsedTime = mins + " min";
  const details =
    p.reads || p.changes
      ? pt
        ? ` Leituras: ${p.reads}. Gravações: ${p.changes}.`
        : ` Reads: ${p.reads}. Writes: ${p.changes}.`
      : "";
  return pt
    ? `🔄 ${elapsedTime} · Turno ativo. Retornos de ferramentas: ${p.tools}.${details} Erros: ${p.errors}.`
    : `🔄 ${elapsedTime} · Active turn. Tool results: ${p.tools}.${details} Errors: ${p.errors}.`;
}
