import {
  AssistantEntry,
  CompactionEntry,
  ResetEntry,
  ToolResultEntry,
} from "@earendil-works/pi-roam/v1";
import {
  conversationKey,
  inputAuthor,
} from "@earendil-works/pi-roam/v1/harness";
import {
  SystemEntry,
  CODEMODE_TOOL_NAME,
  InboxDoc,
  LiveDoc,
  type CommitPublication,
  type ConversationId,
  type EntryRecord,
  type EntryId,
  type SubmissionId,
  type TaskId,
  type Tx,
} from "@earendil-works/pi-roam/v1/worker";
import type { KnownSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { bound } from "./turn.ts";

export const skip = { kind: "skip", text: "" } as const;
const wait = { kind: "wait", text: "" } as const;

const maximumChildren = 8;
type Child = {
  assignment?: SubmissionId;
  carrier?: TaskId;
  report?: SubmissionId;
};
type Chain = {
  original?: SubmissionId;
  children: Map<ConversationId, Child>;
  invalid?: boolean;
};

// Keep identities only. Each child gets one assignment and a unique carrier.
// Durable publishes a carrier's terminal write and its report admission in
// the same commit. Never pair by completion order (or by name).
export function receipts(main: ConversationId) {
  const children = new Map<ConversationId, Child>();
  const chain: Chain = { children };
  function advance({ changes }: CommitPublication) {
    if (chain.invalid) return;
    // Publication order within one commit is unspecified.
    for (const c of changes) {
      if (c.type !== "conversation" || c.value.owner?.conversationId !== main)
        continue;
      if (
        children.size >= maximumChildren ||
        children.has(c.value.id) ||
        c.value.parent
      ) {
        chain.invalid = true;
        return;
      }
      children.set(c.value.id, {});
    }
    for (const c of changes) {
      if (c.type !== "submission" && c.type !== "entry") continue;
      const child = children.get(c.value.conversationId);
      if (!child && c.value.conversationId !== main) continue;
      if (c.type === "entry") {
        if (ResetEntry.is(c.value)) chain.invalid = true;
        continue;
      }
      const sub = c.value;
      if (sub.type !== "input" || sub.status === "unanswered")
        chain.invalid = true;
      if (child) {
        const carrier = sub.notify?.taskId;
        if (
          !carrier ||
          (child.assignment &&
            (child.assignment !== sub.id || child.carrier !== carrier)) ||
          [...children.values()].some(
            (other) => other !== child && other.carrier === carrier,
          )
        )
          chain.invalid = true;
        child.assignment = sub.id;
        child.carrier = carrier;
        continue;
      }
      if (!chain.original) chain.original = sub.id;
      const group = [...children.values()];
      if (
        sub.id === chain.original ||
        group.some((link) => link.report === sub.id)
      )
        continue;
      const matches = group.filter(
        (link) =>
          link.carrier &&
          changes.some(
            (change) =>
              change.type === "task" &&
              change.value.id === link.carrier &&
              change.value.state.status === "terminal" &&
              change.value.state.outcome.status === "completed",
          ),
      );
      if (matches.length !== 1 || matches[0]!.report) chain.invalid = true;
      else matches[0]!.report = sub.id;
    }
  }
  return { chain, advance };
}

// The successful native spawn subjects must cover exactly the observed group.
// No failed or duplicate spawns, new work in report turns or sibling messages.
function spawns(entry: EntryRecord, original: boolean, missing: Set<string>) {
  const m = entry.model?.[0];
  if (
    !ToolResultEntry.is(entry) ||
    m?.role !== "toolResult" ||
    m.toolName !== CODEMODE_TOOL_NAME
  )
    return true;
  const details = m.details as
    | {
        calls?: {
          name: string;
          status: string;
          subject?: { conversation?: string };
        }[];
      }
    | undefined;
  if (!Array.isArray(details?.calls)) return false;
  for (const call of details.calls) {
    if (call?.name === "pi__subagents__tools__send") return false;
    if (call?.name !== "pi__subagents__tools__spawn") continue;
    if (
      !original ||
      m.isError !== false ||
      call.status !== "ok" ||
      !missing.delete(call.subject?.conversation ?? "")
    )
      return false;
  }
  return true;
}
function finalText(e: EntryRecord | undefined) {
  if (!AssistantEntry.is(e) || e.model?.length !== 1) return;
  const m = e.model[0];
  if (
    m?.role !== "assistant" ||
    m.stopReason !== "stop" ||
    m.content.some((p) => p.type === "toolCall")
  )
    return;
  return m.content
    .flatMap((p) => (p.type === "text" ? [p.text] : []))
    .join("")
    .trim();
}
function internal(e: EntryRecord) {
  if (CompactionEntry.is(e)) return true;
  if (inputAuthor(e) || e.model?.length !== 1) return false;
  const m = e.model[0];
  return (
    (SystemEntry.is(e) && m?.role === "system") ||
    (ToolResultEntry.is(e) && m?.role === "toolResult") ||
    (AssistantEntry.is(e) &&
      m?.role === "assistant" &&
      m.stopReason === "toolUse")
  );
}

// Verify one child in the same Durable snapshot as every other child and main.
// Only this worker ever sees the child's answer, to reject a verbatim echo.
async function verifyChild(
  tx: Tx,
  main: ConversationId,
  child: ConversationId,
  link: Child,
  initial: EntryId,
) {
  const { assignment, carrier, report } = link;
  if (!assignment || !carrier || !report) return;
  const edge = await tx.conversation(child);
  const task = await tx.task(carrier);
  if (
    edge?.id !== child ||
    edge.parent ||
    edge.owner?.conversationId !== main ||
    !edge.owner.taskId ||
    task?.id !== carrier ||
    task.owner !== edge.owner.taskId ||
    task.conversationId !== main ||
    task.abortRequested ||
    task.state.status !== "terminal" ||
    task.state.outcome.status !== "completed"
  )
    return;
  const a = await tx.submission(assignment),
    r = await tx.submission(report);
  if (
    a?.type !== "input" ||
    a.id !== assignment ||
    a.status !== "done" ||
    a.entry <= child ||
    a.entry >= initial ||
    a.answer <= a.entry ||
    a.conversationId !== child ||
    a.notify?.taskId !== carrier ||
    r?.type !== "input" ||
    r.id !== report ||
    r.status !== "done" ||
    r.conversationId !== main ||
    r.entry <= a.answer ||
    r.answer <= r.entry ||
    (await tx.doc(LiveDoc, child)).run ||
    (await tx.doc(InboxDoc, child)).items.length
  )
    return;
  const work = await tx.scanEntries(
    { conversationId: child, order: "ascending" },
    400,
  );
  if (work.next || work.items[0]?.id !== a.entry) return;
  const author = inputAuthor(work.items[0]);
  if (
    author?.kind !== "conversation" ||
    !author.main ||
    author.conversation !== conversationKey(main)
  )
    return;
  let raw;
  for (const e of work.items) {
    if (e.conversationId !== child) return;
    if (e.id === a.entry) continue;
    if (e.id === a.answer) raw = finalText(e);
    else if (!internal(e) || (e.id > a.answer && !CompactionEntry.is(e)))
      return;
  }
  if (raw) return { entry: r.entry, answer: r.answer, raw };
}

export async function completion(
  tx: Tx,
  settings: KnownSettings,
  main: ConversationId,
  tag: string,
  chain: Chain,
) {
  const { original, children } = chain;
  if (
    chain.invalid ||
    !original ||
    !children.size ||
    children.size > maximumChildren ||
    settings.ended ||
    settings.main !== conversationKey(main)
  )
    return skip;
  const b = await bound(tx, main, tag);
  if (!b || b.sub.id !== original || b.sub.status !== "done") return skip;
  const initial = b.sub.answer;
  let pending = false;
  for (const [id, link] of children) {
    const row = settings.conversations.get(conversationKey(id));
    if (
      !row?.name ||
      row.archived ||
      row.forkedAt ||
      row.reply ||
      id <= b.entry.id ||
      id >= initial ||
      !link.assignment ||
      !link.carrier
    )
      return skip;
    if (!link.report) {
      const task = await tx.task(link.carrier);
      if (!task || task.state.status === "terminal" || task.abortRequested)
        return skip;
      pending = true;
    }
  }
  // A partial group, even with several settled main answers, never qualifies.
  if (pending || (await tx.doc(LiveDoc, main)).run) return wait;
  if ((await tx.doc(InboxDoc, main)).items.length) return skip;
  const missing = new Set<string>();
  const reports = new Map<EntryId, { key: string; answer: EntryId }>();
  const raw: string[] = [];
  for (const [id, link] of children) {
    const key = conversationKey(id);
    const proof = await verifyChild(tx, main, id, link, initial);
    if (!proof || reports.has(proof.entry)) return skip;
    reports.set(proof.entry, { key, answer: proof.answer });
    missing.add(key);
    if (proof.raw.length <= 4000) raw.push(proof.raw);
  }
  const page = await tx.scanEntries(
    { conversationId: main, minEntryId: b.entry.id, order: "ascending" },
    400,
  );
  if (page.next || page.items[0]?.id !== b.entry.id) return skip;
  // Reports can join one run as steers or each start a run. A steer must
  // settle to the same answer as the run it joined. Never pick by recency.
  let active: EntryId | undefined = initial;
  let text = "";
  for (const e of page.items) {
    if (e.conversationId !== main) return skip;
    if (e.id === b.entry.id || CompactionEntry.is(e)) continue;
    const report = reports.get(e.id);
    if (report) {
      const who = inputAuthor(e);
      if (
        who?.kind !== "subagent" ||
        who.conversation !== report.key ||
        who.outcome !== "answered" ||
        who.name !== settings.conversations.get(who.conversation)?.name ||
        (active !== undefined && active !== report.answer)
      )
        return skip;
      active = report.answer;
      reports.delete(e.id);
    } else if (e.id === active) {
      const answer = finalText(e);
      if (!answer) return skip;
      if (active !== initial) text = answer;
      active = undefined;
    } else if (
      !active ||
      !internal(e) ||
      !spawns(e, active === initial, missing)
    )
      return skip;
  }
  if (
    chain.invalid ||
    active ||
    missing.size ||
    reports.size ||
    !text ||
    text.length > 4000 ||
    raw.some((body) => text.includes(body))
  )
    return skip;
  return { kind: "reply" as const, text };
}
