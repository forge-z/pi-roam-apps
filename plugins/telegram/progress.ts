import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import {
  inputAuthor,
  type InputAuthor,
} from "@earendil-works/pi-roam/v1/harness";
import { telegram } from "./plugin.ts";
import type { Pulse } from "./contract.ts";

export const telegramTag = /^Telegram (\d+)\/(\d+)( @[^ ]+)?$/;
export function matchesTag(who: InputAuthor | null | undefined, tag: string) {
  return (
    who?.kind === "plugin" && who.plugin === telegram.name && who.name === tag
  );
}
type Entry = NonNullable<Parameters<typeof AssistantEntry.is>[0]>;
// Default projection: only counts and fixed categories cross the worker boundary.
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
  if (!telegramTag.test(tag)) return no;
  for (const entry of entries) {
    if (CompactionEntry.is(entry)) continue;
    const who = inputAuthor(entry);
    if (who) return matchesTag(who, tag) ? p : no;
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
// Separate, explicitly enabled projection. pi-ai's provider-supplied phase
// metadata identifies public commentary. Never infer it from prose or tags
// in the text. Do not copy unsigned drafts, reasoning or tool blocks.
export function publicUpdate(
  entries: readonly Entry[],
  after: number,
): Pulse["update"] {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (
      !AssistantEntry.is(entry) ||
      !Number.isSafeInteger(entry.id) ||
      entry.id <= after ||
      entry.model?.length !== 1
    )
      continue;
    const msg = entry.model[0];
    if (msg?.role !== "assistant" || msg.stopReason !== "toolUse") continue;
    const parts = msg.content.filter((p) => p.type === "text");
    if (parts.length !== 1) continue;
    const { text: raw, textSignature } = parts[0]!;
    if (!textSignature || textSignature.length > 512 || raw.length > 700)
      continue;
    try {
      const sig = JSON.parse(textSignature);
      if (
        sig?.v !== 1 ||
        typeof sig.id !== "string" ||
        !sig.id.trim() ||
        sig.phase !== "commentary"
      )
        continue;
    } catch {
      continue;
    }
    const text = raw.trim();
    if (
      !text ||
      stage(text) !== "none" ||
      !text.isWellFormed() ||
      sensitive.test(text)
    )
      continue;
    return { event: Number(entry.id), text };
  }
}
const sensitive =
  /(?:[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]|-----BEGIN|bearer\s+|(?:token|senha|password|secret|api[-_ ]?key)\s*[:=]|sk-[\w-]{12}|gh[pousr]_|\d{4,16}:[\w-]{24,}|https?:\/\/\S*[?@]|\/home\/|\/root\/|\/opt\/|\/etc\/|\x60{3}|<\/?(?:thinking|analysis|tool_call)\b)/iu;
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
