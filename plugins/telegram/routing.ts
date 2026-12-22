// Pure delivery policy. The transport must authenticate the update first and
// serialize event writes per binding. Never resolve a chat from user text.
export type Binding = {
  session: string;
  conversation: string;
  bot: string;
  chat: string;
  user: string;
  topic?: number;
};
export type Origin =
  | { channel: "roam" }
  | {
      channel: "telegram";
      bot: string;
      chat: string;
      user: string;
      topic?: number;
      privateChat: boolean;
    };
export type Turn = {
  session: string;
  conversation: string;
  entry: number;
  origin: Origin;
};
export type State = { latest?: Turn; settled?: number };
function authorized(b: Binding, t: Turn) {
  const o = t.origin;
  return (
    b.session === t.session &&
    b.conversation === t.conversation &&
    Number.isSafeInteger(t.entry) &&
    t.entry > 0 &&
    (o.channel === "roam" ||
      (o.privateChat &&
        o.user === b.user &&
        o.chat === b.chat &&
        o.bot === b.bot &&
        o.topic === b.topic))
  );
}
export function receive(b: Binding, s: State, t: Turn): State {
  if (!authorized(b, t) || t.entry <= (s.latest?.entry ?? 0)) return s;
  return { latest: t, settled: s.settled };
}
// An answer is correlated with the triggering Durable input, not just a time.
// Check again immediately before delivery; a browser reply supersedes pending work.
export function settle(
  b: Binding,
  s: State,
  answer: {
    session: string;
    conversation: string;
    input: number;
    final: boolean;
  },
  presence: "here" | "away" | "unknown",
) {
  const t = s.latest;
  if (
    !t ||
    !authorized(b, t) ||
    !answer.final ||
    answer.session !== b.session ||
    answer.conversation !== b.conversation ||
    t.entry !== answer.input ||
    t.entry <= (s.settled ?? 0)
  )
    return { state: s, action: "ignore" as const };
  const state = { ...s, settled: t.entry };
  if (t.origin.channel === "roam")
    return { state, action: "roam-only" as const };
  return {
    state,
    action: "telegram" as const,
    silent: presence !== "away",
    chat_id: b.chat,
    message_thread_id: b.topic,
  };
}
