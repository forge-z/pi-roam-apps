import { commands } from "./options.ts";
import { select, download, storeMedia } from "./media.ts";
import { format } from "./format.ts";
import type { BridgeConfig, Transport, Update } from "./bridge.ts";
import { setTimeout as sleep } from "node:timers/promises";
import { isMessageId, Targets } from "./feedback.ts";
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
  inbox?: string,
): Transport & { verify(): Promise<void>; registerCommands(): Promise<void> } {
  const targets = new Targets();
  let recent: { conversation: string; text: string; at: number } | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(expiry);
      recent = undefined;
    },
    { once: true },
  );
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
          headers:
            body instanceof FormData
              ? undefined
              : { "content-type": "application/json" },
          body: body instanceof FormData ? body : JSON.stringify(body),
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
  async function sendMessage(body: object, timeout?: number) {
    const sent = await call<{ message_id: number }>(
      "sendMessage",
      body,
      timeout,
    );
    if (!isMessageId(sent?.message_id)) throw new ApiError(0);
    return sent.message_id;
  }
  const updates = (offset: number, peek: boolean) =>
    call<Update[]>(
      "getUpdates",
      {
        offset,
        limit: peek ? 100 : 4,
        timeout: peek ? 0 : 25,
        allowed_updates: ["message", "message_reaction", "callback_query"],
      },
      peek ? 3500 : 40000,
    );
  return {
    async verify() {
      const me = await call<{ id: number; is_bot: boolean }>("getMe", {});
      if (!me.is_bot || String(me.id) !== c.token.split(":")[0])
        throw new ApiError(401);
      const webhook = await call<{ url: string }>("getWebhookInfo", {});
      if (webhook.url) throw new ApiError(409);
    },
    async registerCommands() {
      await call(
        "setMyCommands",
        {
          scope: { type: "chat", chat_id: Number(c.user) },
          commands: c.menu === "complete" ? commands : commands.slice(0, 1),
        },
        5000,
      );
    },
    async peek(offset) {
      // Never move the offset to look for a button or start a second listener.
      return updates(offset, true);
    },
    async next(offset) {
      const batch = await updates(offset, false);
      return batch.length
        ? { ...batch[0], following: batch.slice(1) }
        : undefined;
    },
    targets,
    async acknowledge(id) {
      await call("answerCallbackQuery", { callback_query_id: id }, 5000);
    },
    async progress(text, id) {
      const payload = { chat_id: c.user, text };
      if (id !== undefined) {
        if (!isMessageId(id)) throw new ApiError(0);
        // A missing or unchanged message must never cause another send.
        const edited = await call<{ message_id: number }>(
          "editMessageText",
          { ...payload, message_id: id },
          5000,
        );
        if (edited?.message_id !== id) throw new ApiError(0);
        return id;
      }
      return sendMessage(
        { ...payload, message_thread_id: c.topic, disable_notification: true },
        3000,
      );
    },
    async clearProgress(id) {
      if (isMessageId(id))
        await call("deleteMessage", { chat_id: c.user, message_id: id }, 2000);
    },
    async controls(text, rows, messageId) {
      const payload = {
        chat_id: c.user,
        text,
        reply_markup: { inline_keyboard: rows },
      };
      if (messageId) {
        try {
          await call("editMessageText", { ...payload, message_id: messageId });
          return messageId;
        } catch (e) {
          if (!(e instanceof ApiError) || e.code !== 400) throw e;
        }
      }
      const sent = await call<{ message_id: number }>("sendMessage", {
        ...payload,
        message_thread_id: c.topic,
        disable_notification: true,
      });
      return sent.message_id;
    },
    async closeMenu(id) {
      await call("deleteMessage", { chat_id: c.user, message_id: id });
    },
    async file(conversation) {
      if (
        !recent ||
        recent.conversation !== conversation ||
        Date.now() - recent.at > 600000
      )
        return false;
      const form = new FormData();
      form.set("chat_id", c.user);
      if (c.topic) form.set("message_thread_id", String(c.topic));
      form.set("disable_notification", "true");
      form.set(
        "document",
        new Blob([recent.text], { type: "text/plain" }),
        "resposta.txt",
      );
      await call("sendDocument", form);
      return true;
    },
    async attachment(m) {
      const selected = select(m, c);
      if (!inbox || !selected) throw Error("Unsupported");
      const info = await call<{ file_path: string }>("getFile", {
        file_id: selected.ref.file_id,
      });
      const bytes = await download(c.token, info.file_path, signal, http);
      if (bytes.length !== selected.ref.file_size) throw Error("Invalid size");
      return storeMedia(inbox, selected.ext, bytes, m.caption);
    },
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
    async completion(text, silent) {
      signal.throwIfAborted();
      await sendMessage({
        chat_id: c.user,
        message_thread_id: c.topic,
        disable_notification: silent,
        text,
        link_preview_options: { is_disabled: true },
      });
    },
    async send(text, silent = false, conversation) {
      if (conversation) recent = undefined;
      if (!text.trim()) throw new ApiError(0);
      for (const part of split(text)) {
        // A trailing newline can land in its own chunk. Keep the original for /file.
        if (!part.trim()) continue;
        const formatted =
          text.length <= 4000 ? format(part) : { text: part, entities: [] };
        let rich = formatted.entities.length > 0;
        let retries = 0;
        for (;;) {
          try {
            const text = rich ? formatted.text : part;
            const id = await sendMessage({
              chat_id: c.user,
              disable_notification: silent,
              message_thread_id: c.topic,
              text,
              entities: rich ? formatted.entities : undefined,
              link_preview_options: { is_disabled: true },
            });
            if (conversation) targets.add(id, conversation, text);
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
            await sleep(1000 * Math.max(1, error.delay), undefined, {
              signal,
            }).catch(() => {
              throw new ApiError(0);
            });
          }
        }
      }
      if (!signal.aborted && conversation && text.length <= 100000) {
        recent = { conversation, text, at: Date.now() };
        clearTimeout(expiry);
        expiry = setTimeout(() => {
          recent = undefined;
        }, 600000);
        expiry.unref();
      }
    },
  };
}
