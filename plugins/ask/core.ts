import type { Question, Card } from "./contract.ts";
export function valid({ question, choices }: Question) {
  const clean = (s: string) =>
    s.trim() === s &&
    s.length > 0 &&
    /[^\p{Cf}\p{Z}]/u.test(s) &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\u2028\u2029]/.test(
      s,
    );
  return (
    clean(question) &&
    choices.length >= 2 &&
    choices.length <= 5 &&
    choices.every(clean) &&
    new Set(choices.map((x) => x.normalize("NFKC").toLowerCase())).size ===
      choices.length
  );
}
export function telegram(author: string, request: string, owner: string) {
  const m = /^Telegram (\d+)\/(\d+)(?: @([^: ]+):(\d+))?$/.exec(author);
  if (
    !m ||
    (m[3] && m[3] !== owner) ||
    request !== `inputs:plugin:forge.telegram:telegram:${m[1]}:${m[2]}`
  )
    return;
  return { bot: m[1]!, update: Number(m[2]), user: m[4] };
}
export function pending(card: Card, signal?: AbortSignal) {
  let closed = false;
  const { promise, resolve } = Promise.withResolvers<number>();
  const cancel = () => finish(-1);
  const timer = setTimeout(cancel, Math.max(0, card.expires - Date.now()));
  function finish(index: number) {
    if (
      closed ||
      !Number.isInteger(index) ||
      index < -1 ||
      index >= card.choices.length
    )
      return false;
    closed = true;
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    const ok = Date.now() < card.expires && !signal?.aborted;
    resolve(ok ? index : -1);
    return ok;
  }
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  return {
    card,
    promise,
    finish,
    open: () => !closed && Date.now() < card.expires && !signal?.aborted,
  };
}
