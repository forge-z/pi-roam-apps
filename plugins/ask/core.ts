import type { Question, Card, Change } from "./contract.ts";
export function valid(input: Question) {
  const clean = (s: string) =>
    s.trim() === s &&
    s.length > 0 &&
    /[^\p{Cf}\p{Z}]/u.test(s) &&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\u2028\u2029]/.test(
      s,
    );
  const distinct = (texts: string[]) =>
    new Set(texts.map((x) => x.normalize("NFKC").toLowerCase())).size ===
    texts.length;
  const list = items(input);
  return (
    (!input.more || (list.length >= 2 && list.length <= 5)) &&
    distinct(list.map((i) => i.question)) &&
    list.every(
      ({ question, choices }) =>
        clean(question) &&
        question.length <= 300 &&
        choices.length >= 2 &&
        choices.length <= 5 &&
        choices.every((c) => c.length <= 48 && clean(c)) &&
        distinct(choices),
    )
  );
}
export function items({ question, choices, more }: Question) {
  return [{ question, choices }, ...(more ?? [])];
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
  const list = items(card);
  let revision = 0;
  let rows = list.map(() => ({ index: -1, submitted: false }));
  let closed = false;
  const { promise, resolve } = Promise.withResolvers<number | number[]>();
  const open = () => !closed && Date.now() < card.expires && !signal?.aborted;
  const cancel = () => settle(-1);
  const timer = setTimeout(cancel, Math.max(0, card.expires - Date.now()));
  function settle(answer: number | number[]) {
    if (closed) return false;
    const ok = open();
    closed = true;
    rows = [];
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    resolve(ok ? answer : -1);
    return ok;
  }
  // Legacy pick and Telegram can never settle a group with one click.
  function finish(index: number) {
    if (
      (card.more && index !== -1) ||
      !Number.isInteger(index) ||
      index < -1 ||
      index >= card.choices.length
    )
      return false;
    return settle(index);
  }
  // Per-card optimistic lock. Verify the whole operation before applying any of it.
  function edit(change: Change) {
    if (
      !card.more ||
      !open() ||
      change.id !== card.id ||
      change.revision !== revision
    )
      return false;
    const writable = (i: number) =>
      Number.isInteger(i) && rows[i]?.submitted === false;
    if (change.action === "skip") return settle(-1);
    if (change.action === "save") {
      const { item, index } = change;
      if (
        !writable(item) ||
        !Number.isInteger(index) ||
        index < -1 ||
        index >= list[item]!.choices.length
      )
        return false;
      rows = rows.map((row, i) =>
        i === item ? { index, submitted: false } : row,
      );
    } else if (change.action === "submit") {
      const { items } = change;
      if (
        !items.length ||
        new Set(items).size !== items.length ||
        !items.every((i) => writable(i) && rows[i]!.index >= 0)
      )
        return false;
      rows = rows.map((row, i) =>
        items.includes(i) ? { ...row, submitted: true } : row,
      );
      if (rows.every((row) => row.submitted))
        return settle(rows.map((row) => row.index));
    } else return false;
    revision++;
    return true;
  }
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  // Only the matching owner's panel receives progress; never attach it to the offer.
  function snapshot(): Card | null {
    if (!open()) return null;
    return card.more ? { ...card, progress: { revision, rows } } : card;
  }
  return { card, promise, finish, open, edit, snapshot };
}
