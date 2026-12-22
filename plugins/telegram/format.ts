type Entity = { type: "bold" | "code" | "pre"; offset: number; length: number };
// Telegram counts UTF-16 units, as JS string.length does. Never parse HTML or links.
export function format(text: string) {
  const entities: Entity[] = [];
  let out = "",
    end = 0;
  const pattern =
    /```[\w.+-]*\r?\n([\s\S]+?)```|`([^`\n]+)`|\*\*([^*\n]+)\*\*/g;
  for (const match of text.matchAll(pattern)) {
    if (entities.length === 90) break;
    const value = match[1] ?? match[2] ?? match[3];
    if (!value.trim()) continue;
    out += text.slice(end, match.index);
    entities.push({
      type: match[1] ? "pre" : match[2] ? "code" : "bold",
      offset: out.length,
      length: value.length,
    });
    out += value;
    end = match.index + match[0].length;
  }
  return { text: out + text.slice(end), entities };
}
