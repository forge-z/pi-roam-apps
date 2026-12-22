import { receive, settle, type Binding } from "./routing.ts";
import { feedback, type Reaction, type Targets } from "./feedback.ts";
export type BridgeConfig = {
  session: string;
  person: string;
  user: string;
  topic?: number;
  token: string;
};
export type Request = {
  conversation: string;
  id: string;
  tag: string;
  started: number;
};
export type Pi = {
  main(): Promise<string>;
  send(req: Request & { text: string }): Promise<void>;
  inspect(
    req: Request,
  ): Promise<
    | { kind: "skip" | "wait" }
    | { kind: "reply"; text: string; present: boolean }
  >;
};
export type Update = {
  following?: Update[];
  update_id: number;
  message_reaction?: Reaction;
  message?: {
    message_id?: number;
    from?: { id: number; is_bot: boolean };
    chat: { id: number; type: string };
    message_thread_id?: number;
    date: number;
    text?: string;
    forward_origin?: unknown;
    reply_to_message?: unknown;
  };
};
export type Checkpoint = {
  offset: number;
  delivery?: string;
  since: number;
  pending?: {
    update: number;
    last?: number;
    conversation: string;
    tag: string;
    started: number;
    sent?: boolean;
  };
};
export type Transport = {
  next(offset: number): Promise<Update | undefined>;
  send(
    text: string,
    silent?: boolean,
    conversation?: string,
    replyTo?: number,
  ): Promise<void>;
  typing(signal: AbortSignal): Promise<void>;
  targets: Targets;
  react(id: number, emoji: string): Promise<boolean>;
};
export type Save = (checkpoint: Checkpoint) => Promise<void>;
const maximumWait = 15 * 60_000;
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
) {
  const bot = cfg.token.split(":")[0];
  const update = await api.next(current.offset);
  if (!update) return;
  const n = update.update_id;
  if (!Number.isSafeInteger(n) || n <= 0 || n < current.offset)
    throw Error("Invalid update sequence");
  let last = n;
  const done = (delivery = "ignored") =>
    save({ offset: last + 1, since: current.since, delivery });
  let m = update.message;
  let original: string | undefined;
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
    m.date < current.since ||
    typeof m.text !== "string" ||
    !m.text.trim() ||
    m.text.length > 4096
  )
    return done();
  if (m.text === "/start") {
    await done();
    await api.send("Pi Telegram: conectado. Envie uma mensagem de texto.");
    return;
  }
  if (m.text.startsWith("/")) return done();
  let pending = current.pending;
  let input = m.text;
  let replyTo = m.message_id;
  const retry = pending?.update === n ? (pending.last ?? n) : undefined;
  if (!reaction && !m.reply_to_message && input.length <= 512) {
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
        x.reply_to_message ||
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
      tag: `Telegram ${bot}/${n}`,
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
  const request = { conversation, tag, started, id: `telegram:${bot}:${n}` };
  // SessionControl deduplicates retries by plugin, conversation and requestId.
  indicate(true);
  if (!pending.sent) {
    await pi.send({ ...request, text: input });
    await save({ ...current, pending: { ...pending, sent: true } });
  }
  return {
    async poll() {
      if (now() - started >= maximumWait) {
        await done();
        return true;
      }
      const result = await pi.inspect(request);
      if (result.kind === "wait") return false;
      indicate(false);
      // Reserve before dispatch: a crash may drop a notification but cannot cause
      // the bridge to automatically resend an ambiguous network write.
      if (result.kind !== "reply") {
        await done("superseded");
        return true;
      }
      const decision = settle(
        bind,
        state,
        { session: cfg.session, conversation, input: n, final: true },
        result.present ? "here" : "away",
      );
      if (decision.action !== "telegram" || !result.text.trim()) {
        await done("suppressed");
        return true;
      }
      await done("dispatching");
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
        await api.send(
          text,
          decision.silent,
          conversation,
          id && Number.isSafeInteger(id) && id > 0 ? id : undefined,
        );
      } catch (error) {
        await done("send-failed");
        throw error;
      }
      await done(decision.silent ? "sent-silent" : "sent");
      return true;
    },
  };
}
