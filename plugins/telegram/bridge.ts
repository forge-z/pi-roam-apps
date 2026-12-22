import { receive, settle, type Binding } from "./routing.ts";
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
  update_id: number;
  message?: {
    from?: { id: number; is_bot: boolean };
    chat: { id: number; type: string };
    message_thread_id?: number;
    date: number;
    text?: string;
    forward_origin?: unknown;
  };
};
export type Checkpoint = {
  offset: number;
  since: number;
  pending?: {
    update: number;
    conversation: string;
    tag: string;
    started: number;
    sent?: boolean;
  };
};
export type Transport = {
  next(offset: number): Promise<Update | undefined>;
  send(text: string): Promise<void>;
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
) {
  const bot = cfg.token.split(":")[0];
  const update = await api.next(current.offset);
  if (!update) return;
  const n = update.update_id;
  if (!Number.isSafeInteger(n) || n <= 0 || n < current.offset)
    throw Error("Invalid update sequence");
  const done = () => save({ offset: n + 1, since: current.since });
  const m = update.message;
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
  if (!pending || pending.update !== n) {
    const conversation = await pi.main();
    pending = {
      conversation,
      update: n,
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
  if (!pending.sent) {
    await pi.send({ ...request, text: m.text });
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
      // Reserve before dispatch: a crash may drop a notification but cannot cause
      // the bridge to automatically resend an ambiguous network write.
      if (result.kind !== "reply") {
        await done();
        return true;
      }
      const decision = settle(
        bind,
        state,
        { session: cfg.session, conversation, input: n, final: true },
        result.present ? "here" : "away",
      );
      await done();
      if (decision.action === "telegram" && result.text.trim())
        await api.send(result.text);
      return true;
    },
  };
}
