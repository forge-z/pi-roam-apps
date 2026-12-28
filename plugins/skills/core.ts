import type { Draft } from "./contract.ts";
export const blank: Draft = {
  name: "",
  description: "",
  triggers: "",
  body: "",
};
const words = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];
const key = (s: string) => words(s).join(" ");
const phrases = (s: string) => s.split("\n").map(key).filter(Boolean);
export function validate(d: Draft) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(d.name) || d.name.length > 64)
    return "Use a lowercase name with digits or single hyphens, up to 64 characters.";
  if (
    !d.description.trim() ||
    d.description.length > 400 ||
    /[\r\n]/.test(d.description)
  )
    return "Describe when to use this draft on one line.";
  if (!d.body.trim() || d.body.length > 6000)
    return "Write steps in 1–6,000 characters.";
  if (!phrases(d.triggers).length || d.triggers.length > 500)
    return "Add a trigger phrase (500 characters total).";
  if (
    [d.body, d.triggers, d.description].some(
      (s) =>
        !s.isWellFormed() ||
        /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/u.test(s),
    )
  )
    return "Remove control characters or invalid text.";
  return "";
}
export function overlaps(d: Draft, other: Draft) {
  if (d.name && d.name === other.name) return "Name taken";
  const body = key(d.body);
  if (body && body === key(other.body)) return "Same steps";
  const description = key(d.description);
  if (description && description === key(other.description))
    return "Same description";
  const triggers = new Set(phrases(d.triggers));
  return phrases(other.triggers).some((p) => triggers.has(p))
    ? "Shared trigger"
    : "";
}
export function matcher(d: Draft) {
  const triggers = phrases(d.triggers).map((t) => ` ${t} `);
  return (input: string) => {
    const sample = ` ${key(input)} `;
    return triggers.some((t) => sample.includes(t));
  };
}
// Only use a phrase repeated across distinct owner-supplied examples, never infer actions.
export function suggest(input: string): Draft | undefined {
  const lines = phrases(input);
  for (let size = 5; size >= 2; size--) {
    const seen = new Map<string, string>();
    for (const line of lines) {
      const tokens = line.split(" ");
      for (let i = 0; i <= tokens.length - size; i++) {
        const phrase = tokens.slice(i, i + size).join(" ");
        if (phrase.length > 64) continue;
        const previous = seen.get(phrase);
        if (previous && previous !== line)
          return {
            ...blank,
            name: phrase.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
            description: `Use when asked to ${phrase}.`,
            triggers: phrase,
          };
        seen.set(phrase, line);
      }
    }
  }
  return undefined;
}
export function review(d: Draft) {
  const problem = validate(d);
  if (problem) throw Error(problem);
  return `---\nname: ${JSON.stringify(d.name)}\ndescription: ${JSON.stringify(d.description)}\ndisable-model-invocation: true\n---\n\n${d.body}\n`;
}
// Show changed spans by field. Linear even for a body made of thousands of lines.
export function diff(before: Draft, after: Draft) {
  const changes: string[] = [];
  for (const field of Object.keys(blank) as (keyof Draft)[]) {
    if (before[field] === after[field]) continue;
    const a = before[field].split("\n"),
      b = after[field].split("\n");
    let start = 0;
    while (start < a.length && start < b.length && a[start] === b[start])
      start++;
    while (a.length > start && b.length > start && a.at(-1) === b.at(-1)) {
      a.pop();
      b.pop();
    }
    changes.push(
      `${field} · line ${start + 1}`,
      ...a.slice(start).map((l) => `− ${l}`),
      ...b.slice(start).map((l) => `+ ${l}`),
    );
  }
  return changes.join("\n");
}
