import type { followups, Watch } from "./follow.ts";
import { questions } from "./questions.ts";
import type { Pulse } from "./contract.ts";
import { notice, minute } from "./progress.ts";
import { isReply, replyContext } from "./reply.ts";
import type { Catalog, Selection } from "./models.ts";
import { decide } from "./approvals.ts";
import { ask, agendaAvailable, agendaCommand } from "./agenda.ts";
import { panel, menuAction, type Button } from "./menu.ts";
import { quiet, type Options } from "./options.ts";
import { isZip, select, type Media } from "./media.ts";
import { receive, settle, type Binding } from "./routing.ts";
import { feedback, type Reaction, type Targets } from "./feedback.ts";
export type BridgeConfig = Options & {
  session: string;
  person: string;
  user: string;
  topic?: number;
  token: string;
};
export type Request = {
  diagnostic?: boolean;
  task?: true;
  zip?: true;
  lane?: string;
  conversation: string;
  id: string;
  tag: string;
  started: number;
};
export type Pi = {
  watch?(req: Request): Promise<Watch | undefined>;
  launch?(req: Request & { text: string }): Promise<string>;
  progress?(req: Request, after?: number): Promise<Pulse | undefined>;
  privateMain?(): Promise<string>;
  taskState?(): Promise<{ main: string; idle: boolean }>;
  models?(pick?: Selection): Promise<Catalog | string>;
  main(): Promise<string>;
  send(req: Request & { text: string }): Promise<void>;
  inspect(
    req: Request,
  ): Promise<{ kind: "skip" | "wait" } | { kind: "reply"; text: string }>;
};
export type Update = {
  following?: Update[];
  update_id: number;
  message_reaction?: Reaction;
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; is_bot: boolean };
    message?: {
      message_id: number;
      chat: { type: string; id: number };
      message_thread_id?: number;
      date: number;
    };
  };
  message?: Media & {
    message_id?: number;
    from?: { id: number; is_bot: boolean; language_code?: string };
    chat: { id: number; type: string };
    message_thread_id?: number;
    date: number;
    text?: string;
    forward_origin?: unknown;
    via_bot?: unknown;
    sender_chat?: unknown;
    is_automatic_forward?: boolean;
    media_group_id?: string;
    has_protected_content?: boolean;
    quote?: { text: string; position: number };
    external_reply?: unknown;
    reply_to_message?: {
      message_id: number;
      date: number;
      chat: { id: number; type: string };
      message_thread_id?: number;
      from?: { id: number; is_bot: boolean };
      forward_origin?: unknown;
      external_reply?: unknown;
      via_bot?: unknown;
      sender_chat?: unknown;
      has_protected_content?: boolean;
      text?: string;
      caption?: string;
    };
  };
};
export type Checkpoint = {
  offset: number;
  delivery?: string;
  // Metadata only; never enough to reconstruct a watch or replay a message.
  watching?: number;
  returnAttempt?: number;
  issue?: { started: number; kind: "interrupted" | "uncertain" };
  // Last interactive turn only. No Telegram identifiers, message bodies or errors.
  updates?: { reserved: number; confirmed: number };
  edits?: { attempted: number; confirmed: number };
  muted?: boolean;
  since: number;
  pending?: {
    update: number;
    last?: number;
    conversation: string;
    tag: string;
    started: number;
    sent?: boolean;
    progressAt?: number;
    // Zero reserves an unconfirmed send. Never create a replacement for it.
    progressId?: number;
    milestone?: number;
    updateAfter?: number;
    updateCount?: number;
    updatesConfirmed?: number;
  };
};
export type Transport = {
  completion?(text: string, silent: boolean): Promise<void>;
  next(offset: number): Promise<Update | undefined>;
  peek?(offset: number): Promise<Update[]>;
  send(text: string, silent?: boolean, conversation?: string): Promise<void>;
  progress?(text: string, id?: number): Promise<number>;
  clearProgress?(id: number): Promise<void>;
  acknowledge?(id: string): Promise<void>;
  attachment?(m: Media): Promise<string>;
  file?(conversation: string): Promise<boolean>;
  controls?(
    text: string,
    rows: Button[][],
    messageId?: number,
  ): Promise<number>;
  closeMenu?(id: number): Promise<void>;
  typing(signal: AbortSignal): Promise<void>;
  targets: Targets;
  react(id: number, emoji: string): Promise<boolean>;
};
export type Save = (checkpoint: Checkpoint) => Promise<void>;
const maximumWait = 60 * minute;
// Do not store chat text in the checkpoint. Telegram retains an update until
// getUpdates is called with an offset greater than that update's id.
export async function step(
  cfg: BridgeConfig,
  current: Checkpoint,
  save: Save,
  api: Transport,
  pi: Pi,
  now = Date.now,
  indicate: (on: boolean) => void = () => {},
  follow?: ReturnType<typeof followups>,
) {
  const bot = cfg.token.split(":")[0];
  const update = await api.next(current.offset);
  if (!update) {
    await follow?.tick(current);
    return;
  }
  await follow?.before(current);
  const n = update.update_id;
  if (!Number.isSafeInteger(n) || n <= 0 || n < current.offset)
    throw Error("Invalid update sequence");
  let last = n,
    muted = current.muted === true;
  let progressId =
    current.pending?.update === n ? current.pending.progressId : undefined;
  const edits =
    current.pending?.update === n && current.edits
      ? { ...current.edits }
      : { attempted: 0, confirmed: 0 };
  const done = async (delivery = "ignored") => {
    follow?.settle(current, last + 1);
    await save({
      ...(current.watching ? { watching: current.watching } : {}),
      ...(current.issue ? { issue: current.issue } : {}),
      offset: last + 1,
      since: current.since,
      delivery,
      muted,
      ...(current.updates ? { updates: current.updates } : {}),
      ...(edits.attempted ? { edits } : {}),
    });
    // Never put a network operation between reserving and sending the final reply.
    if (delivery === "dispatching") return;
    const id = progressId;
    progressId = undefined;
    if (id && Number.isSafeInteger(id) && id > 0)
      await api.clearProgress?.(id).catch(() => {});
  };
  let m = update.message;
  let original: string | undefined;
  const callback = update.callback_query;
  if (callback) {
    const origin = callback.message;
    if (!origin || !callback.data || !Number.isSafeInteger(origin.message_id))
      return done();
    m = { ...origin, from: callback.from, text: callback.data };
  }
  const reaction = update.message_reaction;
  if (reaction) {
    const hit = api.targets.find(reaction, cfg.user);
    if (!hit) return done();
    original = hit.conversation;
    m = {
      chat: reaction.chat,
      from: reaction.user,
      message_thread_id: cfg.topic,
      date: reaction.date,
      text: hit.text,
    };
  }
  if (
    !m ||
    m.chat?.type !== "private" ||
    !m.from ||
    m.from.is_bot !== false ||
    String(m.chat.id) !== cfg.user ||
    String(m.from.id) !== cfg.user ||
    m.message_thread_id !== cfg.topic ||
    m.forward_origin ||
    !Number.isSafeInteger(m.date) ||
    m.date < current.since
  )
    return done();
  if (callback) {
    const id = callback.message!.message_id,
      token = callback.data!;
    // Pi Ask callbacks are consumed only by a live, matching question.
    if (token.startsWith("q:")) return done(current.delivery);
    const action = menuAction(api, id, token, now());
    await api.acknowledge?.(callback.id).catch(() => {});
    if (action === "quiet" || action === "sound") muted = action === "quiet";
    await done(current.delivery);
    if (token.startsWith("a:")) {
      await decide(
        api,
        pi,
        (data) => ask(cfg, data),
        id,
        token,
        now,
        () => agendaAvailable(cfg),
      );
      return;
    }
    await panel(cfg, pi, api, { ...current, muted }, token, now(), id);
    return;
  }
  const media = !!(m.photo || m.voice || m.document);
  const zip = isZip(m);
  if (media) {
    if (!api.attachment || !select(m, cfg)) {
      await done("unsupported");
      await api.send(
        zip && !cfg.zip
          ? "ZIP reception is disabled for this bot."
          : !zip && !cfg.media
            ? "Attachments are disabled."
            : (m.document?.file_size ??
                  m.voice?.file_size ??
                  m.photo?.at(-1)?.file_size ??
                  0) > 5242880
              ? "File exceeds 5 MiB."
              : "Unsupported attachment or missing file information.",
        true,
      );
      return;
    }
    m = { ...m, from: m.from, text: "[attachment]" };
  }
  if (
    !m.from ||
    typeof m.text !== "string" ||
    !m.text.trim() ||
    m.text.length > 4096
  )
    return done();
  const cmd = m.text.trim();
  if (!media && !reaction && cmd === "/memory") {
    await done(current.delivery);
    await api.send(
      cfg.memory
        ? `Memory setup · Pi Roam\n\nFor all private bots on your account, open a paired Pi Memory notebook → Telegram → All bots in Pi Roam. For one individual notebook link, send the following line directly in the corresponding Pi Roam web chat with local memory enabled:\n\nPi Memory: Telegram on\n\nTo disconnect there: Pi Memory: Telegram off`
        : "Memory sharing is disabled for this bot.",
      true,
    );
    return;
  }
  if (
    [
      "/menu",
      "/model",
      "/thinking",
      "/start",
      "/help",
      "/crons",
      "/agenda",
      "/status",
      "/quiet",
      "/sound",
      "/file",
    ].includes(cmd)
  ) {
    if (
      !isReply(m) &&
      !m.via_bot &&
      !m.sender_chat &&
      !m.is_automatic_forward &&
      ["/status", "/menu", "/quiet", "/sound", "/help"].includes(cmd)
    )
      follow?.move(current, n + 1);
    if (cmd === "/quiet" || cmd === "/sound") muted = cmd === "/quiet";
    await done(current.delivery);
    await panel(
      cfg,
      pi,
      api,
      { ...current, muted },
      cmd === "/agenda" ? "crons" : cmd.slice(1),
      now(),
    );
    return;
  }
  if (!reaction && !media && /^\/agenda(?:\s|$)/.test(m.text)) {
    const answer = await agendaCommand(cfg, pi, n, m.text);
    await done(current.delivery);
    await api.send(answer, true);
    return;
  }
  if (m.text.startsWith("/")) {
    await done();
    await api.send("Unknown command. Open /menu.", true);
    return;
  }
  let pending = current.pending;
  const quoted = isReply(m);
  let input = m.text;
  let replyTo = m.message_id;
  const retry = pending?.update === n ? (pending.last ?? n) : undefined;
  if (!media && !reaction && !quoted && input.length <= 512) {
    for (const next of (update.following ?? []).slice(0, 3)) {
      const x = next.message;
      if (
        !x ||
        next.message_reaction ||
        !Number.isSafeInteger(next.update_id) ||
        next.update_id <= last ||
        (retry !== undefined && next.update_id > retry) ||
        x.chat?.type !== "private" ||
        x.chat.id !== m.chat.id ||
        x.from?.id !== m.from.id ||
        x.from?.is_bot !== false ||
        x.message_thread_id !== cfg.topic ||
        x.forward_origin ||
        isReply(x) ||
        !Number.isSafeInteger(x.date) ||
        x.date < m.date ||
        x.date - m.date > 2 ||
        typeof x.text !== "string" ||
        !x.text.trim() ||
        x.text.startsWith("/") ||
        x.text.length > 512
      )
        break;
      input += "\n" + x.text;
      last = next.update_id;
      replyTo = x.message_id;
    }
  }
  if (retry !== undefined && last !== retry)
    throw Error("Incomplete Telegram batch");
  if (!pending || pending.update !== n) {
    const conversation = await pi.main();
    if (original && original !== conversation) return done();
    pending = {
      conversation,
      update: n,
      last,
      tag:
        `Telegram ${bot}/${n}` +
        (cfg.memory && !media && !reaction && !quoted && last === n
          ? ` @${cfg.person}:${cfg.user}`
          : ""),
      started: now(),
    };
    await save({ ...current, pending });
  }
  const { conversation, tag, started } = pending;
  if (now() - started >= maximumWait || (await pi.main()) !== conversation)
    return done();
  const bind: Binding = {
    session: cfg.session,
    conversation,
    bot,
    chat: cfg.user,
    user: cfg.user,
    topic: cfg.topic,
  };
  const turn = {
    session: cfg.session,
    conversation,
    entry: n,
    origin: {
      channel: "telegram" as const,
      bot,
      chat: String(m.chat.id),
      user: String(m.from.id),
      privateChat: true,
      topic: m.message_thread_id,
    },
  };
  const state = receive(bind, {}, turn);
  if (!state.latest) return done();
  const request: Request = {
    conversation,
    tag,
    started,
    id: `telegram:${bot}:${n}`,
    ...(zip ? { zip: true } : {}),
  };
  // SessionControl deduplicates retries by plugin, conversation and requestId.
  indicate(true);
  let referenceOK = !quoted;
  if (!pending.sent) {
    if (media) {
      if ((await pi.main()) !== conversation) return done();
      try {
        if (zip && (await pi.privateMain?.()) !== conversation)
          throw Error("Private main required");
        input = await api.attachment!(m);
        if (zip && (await pi.privateMain?.()) !== conversation)
          throw Error("Private main changed");
      } catch {
        await done("attachment-failed");
        await api.send("Could not receive attachment. Please try again.", true);
        return;
      }
    }
    // A restored pre-upgrade memory-eligible tag must never carry quoted content.
    const reference =
      quoted &&
      !tag.includes(" @") &&
      (await pi.privateMain?.().catch(() => undefined)) === conversation
        ? replyContext(m, bot, current.since)
        : undefined;
    if (reference) referenceOK = reference.verified;
    const text = reference
      ? reference.context + "\n\n[Current Telegram message]\n" + input
      : input;
    if (
      !current.pending &&
      !media &&
      !reaction &&
      !quoted &&
      last === n &&
      !m.via_bot &&
      !m.sender_chat &&
      !m.is_automatic_forward
    )
      await follow?.arm(request, last + 1, current);
    await pi.send({ ...request, text });
    await save({ ...current, pending: { ...pending, sent: true } });
  }
  // A receipt means accepted, not successful. Never replay one on journal recovery.
  let receipt = !pending.sent && !reaction && !muted && cfg.receipts !== false;
  // Only the current owner's request can qualify. A verified reference stays
  // untrusted; it never enables memory, follow-ups or a replay. The outbound
  // text still comes exclusively from the exact live provider-marked step.
  let publicUpdates =
    cfg.commentary === true &&
    !!api.completion &&
    !current.pending &&
    !reaction &&
    referenceOK &&
    !m.has_protected_content &&
    m.media_group_id == null &&
    (!media ||
      (!!m.photo &&
        typeof m.caption === "string" &&
        !!m.caption.trim() &&
        m.caption.length <= 1024)) &&
    !m.via_bot &&
    !m.sender_chat &&
    !m.is_automatic_forward &&
    last === n &&
    !muted &&
    !quiet(cfg, started);
  if (publicUpdates && media && !quoted)
    publicUpdates =
      (await pi.privateMain?.().catch(() => undefined)) === conversation;
  let nextSample = started + (publicUpdates ? 3000 : 12000);
  const prompts = questions(cfg, api, pi, conversation, n, last);
  const notify = async (text: string) => {
    await api.send(text, true).catch(() => {});
  };
  return {
    async poll() {
      if (now() - started >= maximumWait) {
        await prompts.clear();
        await done("timeout");
        await notify("Timed out. Check Pi Roam for progress.");
        return true;
      }
      const result = await pi.inspect(request);
      if (result.kind === "wait") {
        await prompts.tick().catch(() => {});
        if (receipt) {
          receipt = false;
          if (
            replyTo &&
            Number.isSafeInteger(replyTo) &&
            replyTo > 0 &&
            !quiet(cfg, now())
          )
            await api.react?.(replyTo, "👀").catch(() => false);
        }
        const at = now();
        if (publicUpdates && quiet(cfg, at)) publicUpdates = false;
        if (
          cfg.progress !== false &&
          pi.progress &&
          pi.privateMain &&
          !muted &&
          !reaction &&
          at >= nextSample &&
          !quiet(cfg, at)
        ) {
          nextSample = at + 12000;
          const after =
            publicUpdates && (pending!.updateCount ?? 0) < 4
              ? (pending!.updateAfter ?? 0)
              : undefined;
          const p = await pi.progress(request, after).catch(() => undefined);
          const update = p?.update;
          if (
            after !== undefined &&
            p?.matched &&
            update &&
            Number.isSafeInteger(update.event) &&
            update.event > after &&
            update.text.trim() &&
            update.text.length <= 700 &&
            api.completion &&
            cfg.commentary === true
          ) {
            // Reserve this entry before sending, with no text in the journal.
            pending = {
              ...pending!,
              sent: true,
              updateAfter: update.event,
              updateCount: (pending!.updateCount ?? 0) + 1,
            };
            current.updates = {
              reserved: pending.updateCount!,
              confirmed: pending.updatesConfirmed ?? 0,
            };
            await save({ ...current, pending, edits });
            const check = await pi
              .progress(request, after)
              .catch(() => undefined);
            if (
              check?.matched &&
              check.update?.event === update.event &&
              check.update.text === update.text &&
              (await pi.privateMain().catch(() => undefined)) ===
                conversation &&
              cfg.commentary === true &&
              !quiet(cfg, now())
            ) {
              const confirmed = await api.completion(update.text, true).then(
                () => true,
                () => false,
              );
              if (confirmed) {
                pending = {
                  ...pending,
                  updatesConfirmed: (pending.updatesConfirmed ?? 0) + 1,
                };
                current.updates = {
                  reserved: pending.updateCount!,
                  confirmed: pending.updatesConfirmed!,
                };
                await save({ ...current, pending, edits });
              }
            }
          }
          const previous = pending!.progressAt;
          const fresh = !!p?.event && p.event > (pending!.milestone ?? 0);
          // Anchor updates to the turn, not to incidental milestones or poll latency.
          // After a gap show only the current minute, never replay missed ticks.
          const tick = started + Math.floor((at - started) / minute) * minute;
          const due = tick > (previous ?? started);
          if (
            p?.matched &&
            (fresh || due) &&
            (await pi.privateMain().catch(() => undefined)) === conversation &&
            !quiet(cfg, now())
          ) {
            // Reserve before sending. A failed or ambiguous notice never replays the turn.
            const durable = fresh && (p.stage === "pr" || p.stage === "review");
            const id = progressId;
            if (!durable && id === undefined) progressId = 0;
            pending = {
              ...pending!,
              progressId,
              sent: true,
              progressAt: fresh ? previous : tick,
              milestone: p.event || pending!.milestone,
            };
            if (!durable && api.progress && id && id > 0) edits.attempted++;
            await save({ ...current, pending, edits });
            const pt =
              m.from?.language_code?.toLowerCase().startsWith("pt") ?? false;
            const text = notice(p, at - started, pt, fresh);
            if (durable) await notify(text);
            else if (
              api.progress &&
              (id === undefined || (Number.isSafeInteger(id) && id > 0))
            ) {
              const sent = await api.progress(text, id).catch(() => undefined);
              if (id && id > 0 && sent === id) {
                edits.confirmed++;
                await save({ ...current, pending, edits });
              }
              if (
                id === undefined &&
                sent &&
                Number.isSafeInteger(sent) &&
                sent > 0
              ) {
                progressId = sent;
                pending = { ...pending, progressId };
                await save({ ...current, pending });
              }
            }
          }
        }
        return false;
      }
      await prompts.clear();
      indicate(false);
      // Reserve before dispatch: a crash may drop a notification but cannot cause
      // the bridge to automatically resend an ambiguous network write.
      if (result.kind !== "reply") {
        await done("superseded");
        return true;
      }
      const decision = settle(bind, state, {
        session: cfg.session,
        conversation,
        input: n,
        final: true,
      });
      if (decision.action !== "telegram" || !result.text.trim()) {
        await done("suppressed");
        return true;
      }
      await done("dispatching");
      let silent: boolean;
      try {
        const id = replyTo;
        const choice =
          !reaction && id && Number.isSafeInteger(id) && id > 0
            ? feedback(result.text, input)
            : undefined;
        let text = result.text;
        if (choice && (await api.react(id!, choice.emoji).catch(() => false))) {
          text = choice.rest;
          if (!text) {
            await done("reacted");
            return true;
          }
        }
        silent = muted || quiet(cfg, now());
        await api.send(text, silent, conversation);
      } catch (error) {
        await done("send-failed");
        throw error;
      }
      await done(silent ? "sent-silent" : "sent");
      return true;
    },
  };
}
