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
import { bound, finalText } from "./turn.ts";
import { telegramTag } from "./progress.ts";

export const skip = { kind: "skip", text: "" } as const;
const wait = { kind: "wait", text: "" } as const;

const maximumChildren = 16;
type Round = {
  assignment?: SubmissionId;
  carrier?: TaskId;
  report?: SubmissionId;
};
type Child = Round & { previous?: Round[] };
type Chain = {
  rounds: boolean;
  tags: string[];
  added: Set<SubmissionId>;
  original?: SubmissionId;
  children: Map<ConversationId, Child>;
  notes: Set<SubmissionId>;
  inlineOnly?: boolean;
  invalid?: boolean;
};

const history = (child: Child) => [...(child.previous ?? []), child];

// Keep identities only. Each assignment needs its own unique carrier.
// Durable publishes a carrier's terminal write and its report admission in
// the same commit. Never pair by completion order (or by name).
export function receipts(main: ConversationId, rounds = false) {
  const children = new Map<ConversationId, Child>();
  const chain: Chain = {
    children,
    rounds,
    tags: [],
    added: new Set(),
    notes: new Set(),
  };
  const links = () => children.values().flatMap(history);
  function join(first: string, next: string) {
    const a = telegramTag.exec(chain.tags.at(-1) ?? first),
      b = telegramTag.exec(next);
    if (
      !rounds ||
      chain.invalid ||
      !children.size ||
      chain.tags.length >= 3 ||
      !a ||
      !b ||
      a[1] !== b[1] ||
      a[3] !== b[3] ||
      !(Number(b[2]) > Number(a[2]))
    )
      return false;
    chain.tags.push(next);
    return true;
  }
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
        if (child.previous?.some((p) => p.assignment === sub.id)) continue;
        if (
          rounds &&
          child.assignment &&
          child.assignment !== sub.id &&
          (child.previous?.length ?? 0) < 2
        ) {
          if (!child.report) chain.inlineOnly = true;
          const { assignment, carrier, report } = child;
          (child.previous ??= []).push({ assignment, carrier, report });
          delete child.assignment;
          delete child.carrier;
          delete child.report;
        }
        const carrier = sub.notify?.taskId;
        if (
          !carrier ||
          (child.assignment &&
            (child.assignment !== sub.id || child.carrier !== carrier)) ||
          links().some((link) => link !== child && link.carrier === carrier)
        )
          chain.invalid = true;
        child.assignment = sub.id;
        child.carrier = carrier;
        continue;
      }
      if (!chain.original) chain.original = sub.id;
      if (
        sub.id === chain.original ||
        chain.added.has(sub.id) ||
        chain.notes.has(sub.id)
      )
        continue;
      const group = links().toArray();
      if (group.some((link) => link.report === sub.id)) continue;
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
      if (
        rounds &&
        !matches.length &&
        /^subagent:[1-9]\d*$/.test(sub.requestId ?? "")
      ) {
        if (chain.notes.size >= maximumChildren) chain.invalid = true;
        else chain.notes.add(sub.id);
      } else if (!matches.length && chain.added.size < chain.tags.length)
        chain.added.add(sub.id);
      else if (matches.length !== 1 || matches[0]!.report) chain.invalid = true;
      else matches[0]!.report = sub.id;
    }
  }
  return { chain, advance, join };
}

// The successful native spawn subjects must cover exactly the observed group.
// Spawns must belong to an authenticated request; reassignments need verified carriers.
function spawns(
  entry: EntryRecord,
  turn: EntryId | undefined,
  missing: Map<string, EntryId>,
  sends: number[],
) {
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
    const send = call?.name === "pi__subagents__tools__send";
    if (!send && call?.name !== "pi__subagents__tools__spawn") continue;
    if (m.isError !== false || call.status !== "ok") return false;
    if (send) sends.push(entry.id);
    else {
      const key = call.subject?.conversation ?? "";
      if (!turn || missing.get(key) !== turn || !missing.delete(key))
        return false;
    }
  }
  return true;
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

// A repeated assignment is not a second spawn. The native send carrier is
// conversation-owned, so require its immutable destination and request too.
async function verifyChild(
  tx: Tx,
  main: ConversationId,
  child: ConversationId,
  link: Child,
  initial: EntryId,
  inlineOnly: boolean,
) {
  const edge = await tx.conversation(child);
  if (
    edge?.id !== child ||
    edge.parent ||
    edge.owner?.conversationId !== main ||
    !edge.owner.taskId ||
    (await tx.doc(LiveDoc, child)).run ||
    (await tx.doc(InboxDoc, child)).items.length
  )
    return;
  const work = await tx.scanEntries(
    { conversationId: child, order: "ascending" },
    400,
  );
  if (work.next) return;
  const proofs: {
    entry: EntryId;
    answer: EntryId;
    raw: string;
  }[] = [];
  // Native steers can settle together. One atomic report per distinct
  // child answer, not per submission: either carrier may publish it first.
  let shared: EntryId | undefined;
  let receipt: SubmissionId | undefined;
  let cursor = 0;
  for (const { assignment, carrier, report } of history(link)) {
    if (!assignment || !carrier) return;
    const task = await tx.task(carrier),
      a = await tx.submission(assignment);
    if (
      task?.id !== carrier ||
      task.conversationId !== main ||
      task.abortRequested ||
      task.state.status !== "terminal" ||
      task.state.outcome.status !== "completed" ||
      a?.type !== "input" ||
      a.id !== assignment ||
      a.status !== "done" ||
      a.entry <= child ||
      a.answer <= a.entry ||
      a.conversationId !== child ||
      a.notify?.taskId !== carrier ||
      (shared && a.answer !== shared) ||
      (receipt && report)
    )
      return;
    receipt ??= report;
    const prev = proofs.at(-1);
    if (prev || shared) {
      const input = task.input as {
        to?: number;
        first?: boolean;
        from?: unknown;
        waits?: unknown;
      } | null;
      if (
        task.owner !== undefined ||
        task.kind !== "pi.subagents.reporter" ||
        !task.background ||
        input?.to !== child ||
        input.first !== false ||
        input.from !== undefined ||
        input.waits !== undefined ||
        a.requestId !== `subagent:${carrier}:1` ||
        // The original run may steer again before a previous report is placed.
        (prev && a.entry <= prev.entry && !inlineOnly)
      )
        return;
      while (CompactionEntry.is(work.items[cursor])) cursor++;
    } else if (task.owner !== edge.owner.taskId || a.entry >= initial) return;
    const start = work.items[cursor++];
    if (!start || start.conversationId !== child || start.id !== a.entry)
      return;
    const who = inputAuthor(start);
    if (
      who?.kind !== "conversation" ||
      !who.main ||
      who.conversation !== conversationKey(main)
    )
      return;
    while (cursor < work.items.length && work.items[cursor]!.id < a.answer) {
      const e = work.items[cursor]!;
      if (inputAuthor(e)) break; // Must match the next observed assignment below.
      if (e.conversationId !== child || !internal(e)) return;
      cursor++;
    }
    if (work.items[cursor] && work.items[cursor]!.id < a.answer) {
      shared = a.answer;
      continue;
    }
    if (!receipt) return;
    const r = await tx.submission(receipt);
    if (
      r?.type !== "input" ||
      r.id !== receipt ||
      r.status !== "done" ||
      r.conversationId !== main ||
      r.entry <= a.answer ||
      r.answer <= r.entry
    )
      return;
    shared = undefined;
    receipt = undefined;
    const end = work.items[cursor++];
    if (end?.id !== a.answer || end.conversationId !== child) return;
    const raw = finalText(end, "continuation");
    if (!raw) return;
    proofs.push({ entry: r.entry, answer: r.answer, raw });
  }
  if (
    shared ||
    work.items
      .slice(cursor)
      .some((e) => e.conversationId !== child || !CompactionEntry.is(e))
  )
    return;
  return proofs;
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
  const turns = new Map<EntryId, EntryId>([[b.entry.id, initial]]);
  let last = initial;
  if (chain.tags.length !== chain.added.size) return skip;
  const extra = new Set(chain.added);
  for (const next of chain.tags) {
    const x = await bound(tx, main, next);
    if (
      !x ||
      !extra.delete(x.sub.id) ||
      x.sub.status !== "done" ||
      x.entry.id <= last ||
      x.sub.answer <= x.entry.id
    )
      return skip;
    turns.set(x.entry.id, x.sub.answer);
    last = x.sub.answer;
  }
  let pending = false;
  const missing = new Map<string, EntryId>();
  for (const [id, link] of children) {
    const key = conversationKey(id);
    const row = settings.conversations.get(key);
    const turn = turns.entries().find(([start, end]) => id > start && id < end);
    if (
      !row?.name ||
      row.archived ||
      row.forkedAt ||
      row.reply ||
      !turn ||
      !link.assignment ||
      !link.carrier
    )
      return skip;
    missing.set(key, turn[1]);
    if (!link.report) {
      const task = await tx.task(link.carrier);
      if (!task || task.abortRequested) return skip;
      if (task.state.status !== "terminal") pending = true;
      else if (!link.previous) return skip;
    }
  }
  // A partial group, even with several settled main answers, never qualifies.
  if (pending || (await tx.doc(LiveDoc, main)).run) return wait;
  if ((await tx.doc(InboxDoc, main)).items.length) return skip;
  const reports = new Map<EntryId, { key: string; answer: EntryId }>();
  const raw: string[] = [];
  const sends: number[] = [],
    repeats: number[] = [];
  for (const [id, link] of children) {
    const key = conversationKey(id);
    const end = missing.get(key);
    if (end === undefined) return skip;
    const proofs = await verifyChild(
      tx,
      main,
      id,
      link,
      end,
      !!chain.inlineOnly,
    );
    if (!proofs) return skip;
    for (const round of history(link).slice(1)) repeats.push(round.carrier!);
    for (const proof of proofs) {
      if (reports.has(proof.entry)) return skip;
      reports.set(proof.entry, { key, answer: proof.answer });
      if (proof.raw.length <= 4000) raw.push(proof.raw);
    }
  }
  // A child can send a note before its final report. Prove the exact
  // native send task; a conversation author or a matching name is not proof.
  const notes = new Map<EntryId, ConversationId>();
  for (const id of chain.notes) {
    const s = await tx.submission(id);
    if (
      s?.type !== "input" ||
      s.id !== id ||
      s.conversationId !== main ||
      s.status !== "done" ||
      s.answer !== initial ||
      s.entry >= initial
    )
      return skip;
    const taskId = Number(s.requestId?.slice("subagent:".length)) as TaskId;
    if (
      !Number.isSafeInteger(taskId) ||
      s.requestId !== `subagent:${taskId}` ||
      taskId >= s.entry
    )
      return skip;
    const task = await tx.task(taskId);
    const call = (
      task?.input as {
        call?: { name?: string; arguments?: { to?: string; message?: string } };
      } | null
    )?.call;
    if (
      task?.id !== taskId ||
      task.kind !== "pi.tool" ||
      task.abortRequested ||
      task.state.status !== "terminal" ||
      task.state.outcome.status !== "completed" ||
      !children.has(task.conversationId) ||
      taskId <= task.conversationId ||
      call?.name !== "pi__subagents__tools__send" ||
      call.arguments?.to !== "main" ||
      typeof call.arguments.message !== "string" ||
      notes.has(s.entry)
    )
      return skip;
    raw.push(call.arguments.message.trim());
    notes.set(s.entry, task.conversationId);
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
  let request = true;
  const inline =
    !chain.tags.length &&
    reports.size > 0 &&
    reports.values().every((r) => r.answer === initial);
  if (!inline && (chain.inlineOnly || notes.size)) return skip;
  turns.delete(b.entry.id);
  for (const e of page.items) {
    if (e.conversationId !== main) return skip;
    if (e.id === b.entry.id || CompactionEntry.is(e)) continue;
    const next = turns.get(e.id);
    if (next) {
      if (active !== undefined) return skip;
      active = next;
      request = true;
      text = "";
      turns.delete(e.id);
      continue;
    }
    const note = notes.get(e.id);
    if (note) {
      const who = inputAuthor(e);
      if (
        who?.kind !== "conversation" ||
        who.main ||
        who.conversation !== conversationKey(note) ||
        who.name !== settings.conversations.get(who.conversation)?.name ||
        active !== initial
      )
        return skip;
      notes.delete(e.id);
      continue;
    }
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
      const answer = finalText(e, "continuation");
      if (!answer) return skip;
      if (!request || inline) text = answer;
      request = false;
      active = undefined;
    } else if (
      !active ||
      !internal(e) ||
      !spawns(e, request ? active : undefined, missing, sends)
    )
      return skip;
  }
  if (
    chain.invalid ||
    active ||
    turns.size ||
    sends.length !== repeats.length ||
    repeats.sort((a, b) => a - b).some((id, i) => id >= sends[i]!) ||
    missing.size ||
    reports.size ||
    notes.size ||
    !text ||
    text.length > 4000 ||
    raw.some((body) => text.includes(body))
  )
    return skip;
  return { kind: inline ? "inline" : "reply", text } as const;
}
