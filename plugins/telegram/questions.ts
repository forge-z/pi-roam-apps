import { channel } from "node:diagnostics_channel";
import type { BridgeConfig, Pi, Transport } from "./bridge.ts";
// Optional, in-process Pi Ask capability. Only the bridge handling the exact
// live Telegram submission can claim it. No bot token goes on the channel.
type Offer = {
  card: { question: string; choices: string[]; language: string };
  open: () => boolean;
  finish: (index: number) => boolean;
};
const bus = channel("forge.ask.telegram.v1");
export function questions(
  cfg: BridgeConfig,
  api: Transport,
  pi: Pi,
  main: string,
  update: number,
  last: number,
) {
  const bot = cfg.token.split(":")[0]!;
  let resumeAt = 0;
  let live: { q: Offer; message: number; keys: string[] } | undefined;
  async function clear() {
    const old = live;
    live = undefined;
    if (old) await api.clearProgress?.(old.message).catch(() => {});
  }
  async function tick() {
    if (live && !live.q.open()) await clear();
    if (!api.controls || !api.peek || !pi.privateMain) return;
    if (!live) {
      if (!bus.hasSubscribers) return;
      const offers: Offer[] = [];
      bus.publish({
        session: cfg.session,
        person: cfg.person,
        user: cfg.user,
        bot,
        main,
        update,
        offers,
      });
      const q = offers[0];
      if (
        offers.length !== 1 ||
        !q ||
        (await pi.privateMain()) !== main ||
        !q.open()
      )
        return;
      const { question, choices, language } = q.card;
      const pt = language === "pt-BR";
      const labels = [...choices, pt ? "Pular" : "Skip"];
      const keys = labels.map(() => "q:" + crypto.randomUUID());
      // Claim precedes dispatch. An ambiguous send is never repeated.
      const message = await api.controls(
        `Pi Ask · ${pt ? "Escolha uma opção · Não autoriza ações" : "Clarification only, not approval"} · 2 min\n\n${question}\n\n${choices.map((x, i) => `${i + 1}. ${x}`).join("\n")}`,
        labels.map((text, i) => [
          {
            text: i < choices.length ? `${i + 1}. ${text}` : text,
            callback_data: keys[i]!,
          },
        ]),
      );
      if (!Number.isSafeInteger(message) || message <= 0) return;
      live = { q, message, keys };
      if (!q.open()) await clear();
      return;
    }
    const { q, message, keys } = live;
    if (!q.open()) return clear();
    // Same offset as the original input: no acknowledgement or advancing past
    // queued messages. Ordinary polling consumes these updates after the turn.
    if (Date.now() < resumeAt) return;
    const updates = await api.peek(update).catch((failure: unknown) => {
      const delay = (failure as { delay?: number } | null)?.delay;
      resumeAt =
        Date.now() +
        1000 * (typeof delay === "number" && delay > 0 ? delay : 5);
      return [];
    });
    for (const u of updates) {
      if (!Number.isSafeInteger(u.update_id) || u.update_id <= last) continue;
      const c = u.callback_query,
        m = c?.message;
      if (
        !c ||
        !m ||
        m.message_id !== message ||
        m.chat?.type !== "private" ||
        String(m.chat.id) !== cfg.user ||
        m.message_thread_id !== cfg.topic ||
        c.from?.is_bot !== false ||
        String(c.from.id) !== cfg.user ||
        !c.data
      )
        continue;
      const index = keys.indexOf(c.data);
      if (index < 0) continue;
      if ((await pi.privateMain()) !== main || !q.open()) return;
      q.finish(index === keys.length - 1 ? -1 : index);
      await api.acknowledge?.(c.id).catch(() => {});
      await clear();
      return;
    }
  }
  return { tick, clear };
}
