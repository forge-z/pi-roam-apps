import type { BridgeConfig, Transport, Update } from "./bridge.ts";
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
  async function call<T>(method: string, body: object): Promise<T> {
    let result;
    try {
      const res = await http(
        `https://api.telegram.org/bot${c.token}/${method}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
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
      return (
        await call<Update[]>("getUpdates", {
          offset,
          limit: 1,
          timeout: 25,
          allowed_updates: ["message"],
        })
      )[0];
    },
    async send(text) {
      for (const part of split(text)) {
        for (let attempt = 0; ; attempt++) {
          try {
            await call("sendMessage", {
              chat_id: c.user,
              message_thread_id: c.topic,
              text: part,
              link_preview_options: { is_disabled: true },
            });
            break;
          } catch (error) {
            if (
              !(error instanceof ApiError) ||
              error.code !== 429 ||
              attempt >= 2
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
