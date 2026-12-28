import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import type {
  Tx,
  EntryRecord,
  ConversationId,
  LiveState,
} from "@earendil-works/pi-roam/v1/worker";
import { telegram } from "./plugin.ts";
import { summarize, publicUpdate, telegramTag } from "./progress.ts";

// Pi Roam 1.12 SessionControl.send namespaces the request by plugin.
// Its answer() attributes a final to the nearest user-role entry, which can
// instead be a compaction. Bind to the actual durable input and answer IDs.
export async function bound(tx: Tx, conversation: ConversationId, tag: string) {
  const m = telegramTag.exec(tag);
  if (!m) return;
  const sub = await tx.submissionByRequest(
    conversation,
    `inputs:plugin:${telegram.name}:telegram:${m[1]}:${m[2]}`,
  );
  if (
    sub?.type !== "input" ||
    sub.conversationId !== conversation ||
    !sub.entry
  )
    return;
  const entry = await tx.entry(sub.entry);
  if (!entry || entry.conversationId !== conversation) return;
  const a = inputAuthor(entry);
  if (a?.kind !== "plugin" || a.plugin !== telegram.name || a.name !== tag)
    return;
  return { sub, entry };
}
export async function pulse(
  tx: Tx,
  conversationId: ConversationId,
  run: LiveState["run"],
  tag: string,
  after?: number,
) {
  const no = () => summarize([], tag);
  if (!run || run.inputs.length !== 1) return no();
  const b = await bound(tx, conversationId, tag);
  if (
    !b ||
    b.sub.status !== "placed" ||
    run.inputs[0] !== b.sub.id ||
    run.first !== b.entry.id
  )
    return no();
  const page = await tx.scanEntries(
    { conversationId, minEntryId: b.entry.id, order: "descending" },
    200,
  );
  // If the window is full, the one active submission still identifies the
  // turn. Counts in that case describe only the most recent 200 entries.
  const result = summarize([...page.items, b.entry], tag);
  // Counts can be partial. For actual text require the exact input inside
  // the bounded window, with no intervening user, reset or foreign entry.
  if (
    result.matched &&
    after !== undefined &&
    !page.next &&
    page.items.at(-1)?.id === b.entry.id &&
    page.items.every(
      (e) =>
        e.conversationId === conversationId &&
        (e.id === b.entry.id || CompactionEntry.is(e) || !inputAuthor(e)),
    )
  ) {
    const update = publicUpdate(page.items, Math.max(b.entry.id, after));
    if (update) result.update = update;
  }
  return result;
}
// Continuations require an unambiguous standalone answer, not a mixed step.
export function finalText(
  entry: EntryRecord | undefined,
  mode: "interactive" | "continuation",
) {
  const strict = mode === "continuation";
  if (!AssistantEntry.is(entry) || (strict && entry.model?.length !== 1))
    return;
  const m = entry.model?.[0];
  if (
    m?.role !== "assistant" ||
    m.stopReason !== "stop" ||
    (strict && m.content.some((p) => p.type === "toolCall"))
  )
    return;
  const text = m.content
    .flatMap((p) => (p.type === "text" ? [p.text] : []))
    .join("");
  return strict ? text.trim() : text;
}
const skip = { kind: "skip", text: "" } as const;
export async function final(
  tx: Tx,
  conversationId: ConversationId,
  tag: string,
) {
  const b = await bound(tx, conversationId, tag);
  if (!b || b.sub.status !== "done") return skip;
  const { answer } = b.sub;
  const entry = await tx.entry(answer);
  if (!entry || entry.conversationId !== conversationId) return skip;
  const text = finalText(entry, "interactive");
  if (!text?.trim()) return skip;
  // Never attribute a shared/steered answer to the original Telegram sender.
  const query = {
    conversationId,
    minEntryId: b.entry.id,
    order: "descending" as const,
  };
  let page = await tx.scanEntries(query, 100);
  for (;;) {
    for (const e of page.items) {
      if (e.id === b.entry.id) return { kind: "reply" as const, text };
      if (CompactionEntry.is(e)) continue;
      if (
        e.id > answer ||
        ResetEntry.is(e) ||
        inputAuthor(e) ||
        e.model?.some((p) => p.role === "user")
      )
        return skip;
    }
    if (!page.next) return skip;
    page = await tx.scanEntries(query, 100, page.next);
  }
}
