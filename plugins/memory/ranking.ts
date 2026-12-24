import type { Note } from "./core.ts";
import { concepts, similarity } from "./concepts.ts";
const ignored = new Set(
  "que para com por uma dos das como meu minha qual what the for and this you are your can use".split(
    " ",
  ),
);
function terms(s: string) {
  return (
    s
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[a-z0-9]{3,}/g) ?? []
  ).filter((t) => !ignored.has(t));
}
// One insertion, deletion, substitution or adjacent transposition. Avoid fuzzy IDs.
function close(a: string, b: string) {
  if (a.length > b.length) return close(b, a);
  if (
    a.length < 5 ||
    b.length > 32 ||
    b.length - a.length > 1 ||
    /\d/.test(a + b)
  )
    return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
export function search(
  notes: Note[],
  input: string,
  boost?: (key: string, query: string[]) => number,
  now = Date.now(),
) {
  const query = [...new Set(terms(input))].slice(0, 32),
    vector = concepts(input);
  const df = new Map<string, number>();
  let total = 0;
  const docs = notes.map((n) => {
    const line = n.key + " " + n.text,
      words = terms(line),
      tf = new Map<string, number>();
    total += words.length;
    for (const w of words) tf.set(w, (tf.get(w) ?? 0) + 1);
    for (const w of tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    return { n, line, tf, length: words.length };
  });
  const avg = total / notes.length || 1;
  return docs
    .map(({ n, line, tf, length }) => {
      let score =
        (boost?.(n.key, query) ?? 0) + 0.65 * similarity(vector, line);
      const norm = 1.2 * (0.25 + (0.75 * length) / avg);
      for (const q of query) {
        const count = tf.get(q);
        if (count) {
          const freq = df.get(q)!;
          const idf = Math.log(1 + (notes.length - freq + 0.5) / (freq + 0.5));
          score += (idf * count * 2.2) / (count + norm);
        } else if (q.length >= 5 && [...tf.keys()].some((t) => close(q, t)))
          score += df.has(q) ? 0.01 : 0.22;
      }
      const age = now - Date.parse(n.date);
      if (age >= 0) score *= 1 + 0.08 / (1 + age / 2592000000);
      return { n, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.n);
}
// Count after escaping to bound actual model context, never split a JSON object.
export function contextPayload(
  hits: readonly { key: string; text: string; scope: string }[],
) {
  const selected = [];
  let used = 2;
  for (const hit of hits.slice(0, 4)) {
    const item = JSON.stringify(hit).replaceAll("<", "\\u003c");
    const size = item.length + Number(selected.length > 0);
    if (used + size > 1200) continue;
    used += size;
    selected.push(item);
  }
  return selected.length ? "[" + selected.join(",") + "]" : undefined;
}
