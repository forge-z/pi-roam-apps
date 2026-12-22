import { format } from "./format.ts";
import type { BridgeConfig, Transport, Update } from "./bridge.ts";
import { Targets } from "./feedback.ts";
export class ApiError extends Error {
  readonly code: number;
  readonly delay: number;
  constructor(code: number, delay = 5) {
    super(`Telegram error ${code}`);
    this.code = code;
    this.delay = delay;
  }
}
export function split(text: string) {
  const parts: string[] = [];
  let block = "";
  for (const ch of text) {
    if (block.length + ch.length > 4000) {
      parts.push(block);
      block = "";
    }
    block += ch;
  }
  if (block) parts.push(block);
  return parts;
}
export function transport(
  c: BridgeConfig,
  signal: AbortSignal,
  http = fetch,
): Transport & { verify(): Promise<void> } {
  const targets = new Targets();
  async function call<T>(
    method: string,
    body: object,
    timeout = 40000,
    extra?: AbortSignal,
  ): Promise<T> {
    let result;
    try {
      const res = await http(
        `https://api.telegram.org/bot${c.token}/${method}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.any([
            signal,
            AbortSignal.timeout(timeout),
            ...(extra ? [extra] : []),
          ]),
          redirect: "error",
        },
      );
      result = (await res.json()) as {
        ok: boolean;
        result: T;
        error_code?: number;
        parameters?: { retry_after?: number };
      };
    } catch {
      throw new ApiError(0);
    }
    if (!result?.ok)
      throw new ApiError(
        result?.error_code ?? 0,
        result?.parameters?.retry_after ?? 5,
      );
    return result.result;
  }
  return {
    async verify() {
      const me = await call<{ id: number; is_bot: boolean }>("getMe", {});
      if (!me.is_bot || String(me.id) !== c.token.split(":")[0])
        throw new ApiError(401);
      const webhook = await call<{ url: string }>("getWebhookInfo", {});
      if (webhook.url) throw new ApiError(409);
    },
    async next(offset) {
      const updates = await call<Update[]>("getUpdates", {
        offset,
        limit: 4,
        timeout: 25,
        allowed_updates: ["message", "message_reaction"],
      });
      return updates.length
        ? { ...updates[0], following: updates.slice(1) }
        : undefined;
    },
    targets,
    async typing(abort) {
      await call(
        "sendChatAction",
        { chat_id: c.user, message_thread_id: c.topic, action: "typing" },
        3000,
        abort,
      );
    },
    async react(id, emoji) {
      return (
        (await call<boolean>(
          "setMessageReaction",
          {
            chat_id: c.user,
            message_id: id,
            reaction: [{ type: "emoji", emoji }],
          },
          5000,
        )) === true
      );
    },
    async send(text, silent = false, conversation, replyTo) {
      for (const part of split(text)) {
        const formatted =
          text.length <= 4000 ? format(part) : { text: part, entities: [] };
        let rich = formatted.entities.length > 0;
        let retries = 0;
        for (;;) {
          try {
            const sent = await call<{ message_id: number }>("sendMessage", {
              chat_id: c.user,
              disable_notification: silent,
              message_thread_id: c.topic,
              text: rich ? formatted.text : part,
              entities: rich ? formatted.entities : undefined,
              reply_parameters: replyTo
                ? { message_id: replyTo, allow_sending_without_reply: true }
                : undefined,
              link_preview_options: { is_disabled: true },
            });
            if (conversation)
              targets.add(
                sent.message_id,
                conversation,
                rich ? formatted.text : part,
              );
            break;
          } catch (error) {
            if (rich && error instanceof ApiError && error.code === 400) {
              rich = false;
              continue;
            }
            if (
              !(error instanceof ApiError) ||
              error.code !== 429 ||
              retries++ >= 2
            )
              throw error;
            await new Promise<void>((resolve, reject) => {
              const abort = () => {
                clearTimeout(timer);
                reject(new ApiError(0));
              };
              const timer = setTimeout(
                () => {
                  signal.removeEventListener("abort", abort);
                  resolve();
                },
                1000 * Math.max(1, error.delay),
              );
              signal.addEventListener("abort", abort, { once: true });
              if (signal.aborted) abort();
            });
          }
        }
      }
    },
  };
}
