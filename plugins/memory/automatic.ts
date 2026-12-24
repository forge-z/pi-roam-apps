import { search } from "./ranking.ts";
import { parse, type Note } from "./core.ts";

// A local, finite vocabulary: never copy arbitrary message text into automatic notes.
export const AUTO = "memory.auto";
const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const style = new Map([
  ["curtas", "curtas"],
  ["curtas e diretas", "curtas e diretas"],
  ["simples e diretas", "simples e diretas"],
  ["diretas", "diretas"],
  ["concisas", "concisas"],
  ["detalhadas", "detalhadas"],
  ["longas", "longas"],
  ["brief", "brief"],
  ["short", "short"],
  ["detailed", "detailed"],
]);
const language = new Map([
  ["portugues", "Português"],
  ["portugues brasileiro", "Português brasileiro"],
  ["portugues do brasil", "Português brasileiro"],
  ["ingles", "English"],
  ["espanhol", "Español"],
  ["english", "English"],
  ["portuguese", "Português"],
  ["spanish", "Español"],
]);
const tech = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Go",
  "Rust",
  "Java",
  "Bun",
  "Node.js",
  "Deno",
  "VS Code",
  "Neovim",
  "Vim",
  "Linux",
  "macOS",
  "Windows",
];
export function extract(input: string) {
  if (input.length > 120 || /[\r\n]/.test(input)) return;
  const sentence = fold(input.trim())
    .replace(/\s+/g, " ")
    .replace(/[.!]$/, "")
    .replace(
      /^(?:na verdade|corrigindo|correcao|actually|correction)[:,]? /,
      "",
    )
    .replace(
      /^(?:agora |now )?(?:passei a usar|uso|i switched to|i use) (.+) (?:como meu editor|as my editor)$/,
      "meu editor e $1",
    )
    .replace(
      /^(?:agora )?(?:eu )?prefiro que (?:voce )?responda em /,
      "prefiro respostas em ",
    )
    .replace(
      /^(?:agora )?(?:eu )?prefiro (?:que )?(?:voce )?(?:seja|responda de forma) (?:mais )?(?:curto e direto|curta e direta|breve e direto|simples e direto)$/,
      "prefiro respostas curtas e diretas",
    );
  let m =
    /^(?:agora |now )?(?:(?:eu )?prefiro respostas (.+)|i prefer (\w+) (?:answers|replies))$/.exec(
      sentence,
    );
  const tone = m && style.get(m[1] ?? m[2]);
  if (tone)
    return {
      key: "auto.style",
      text: `Preferred reply style / estilo de resposta: ${tone}`,
    };
  m =
    /^(?:agora |now )?(?:(?:eu )?prefiro (?:respostas em |conversar em )?|meu idioma e |i prefer (?:answers in )?|my language is )(.+)$/.exec(
      sentence,
    );
  const lang = m && language.get(m[1]);
  if (lang)
    return {
      key: "auto.language",
      text: `Preferred language / idioma: ${lang}`,
    };
  m =
    /^(?:agora |now )?(?:minha linguagem favorita e |my favorite programming language is |meu runtime padrao e |my default runtime is |meu editor e |my editor is |meu sistema operacional e |my operating system is )(.+)$/.exec(
      sentence,
    );
  if (!m) return;
  const i = tech.findIndex((t) => fold(t) === m[1]);
  const category = sentence.includes("editor ")
    ? "editor"
    : sentence.includes("runtime ")
      ? "runtime"
      : /operating system |sistema operacional /.test(sentence)
        ? "os"
        : "programming";
  if (
    i < 0 ||
    category !==
      (i < 6 ? "programming" : i < 9 ? "runtime" : i < 12 ? "editor" : "os")
  )
    return;
  return { key: `auto.${category}`, text: `${category}: ${tech[i]}` };
}
export function enabled(data: string, person: string) {
  return (
    !!person &&
    parse(data).some((n) => n.key === AUTO && n.text === `on:${person}`)
  );
}
export function candidate(
  data: string,
  person: string,
  input: string,
  entry: number,
) {
  if (!enabled(data, person) || !Number.isSafeInteger(entry) || entry < 0)
    return;
  const fact = extract(input);
  if (!fact) return;
  const old = parse(data).find((n) => n.key === fact.key);
  const prefix = `auto:${person}:`;
  if (
    old &&
    (!old.source.startsWith(prefix) ||
      Number(old.source.slice(prefix.length)) >= entry ||
      old.text === fact.text)
  )
    return;
  return {
    ...fact,
    source: `${prefix}${entry}`,
    expected: old?.revision ?? "",
  };
}
const subjects: Record<string, readonly string[]> = {
  "auto.os": ["sistema", "operacional", "operating", "platform", "plataforma"],
  "auto.programming": ["linguagem", "programacao", "programming"],
  "auto.editor": ["editor", "ide"],
  "auto.runtime": ["runtime", "execucao"],
  "auto.language": ["idioma", "lingua", "language"],
  "auto.style": ["resposta", "respostas", "estilo", "tom", "reply", "style"],
};
export function relevant(data: string, person: string, input: string) {
  if (!enabled(data, person)) return [];
  return rank(parse(data), person, input);
}
export function rank(notes: Note[], person: string, input: string) {
  const visible = notes.filter(
    (n) =>
      !n.key.startsWith("memory.") &&
      (!(n.key.startsWith("episode.") || n.key.startsWith("procedure.")) ||
        n.source.startsWith(`entry:${person}:`)) &&
      (!n.key.startsWith("auto.") || n.source.startsWith(`auto:${person}:`)),
  );
  // Only generated episode keys are interchangeable. A manual key can
  // change the meaning of an identical value. Compare before clipping.
  const seen = new Set<string>();
  function distinct(n: Note) {
    if (!n.key.startsWith("episode.")) return true;
    if (seen.has(n.text)) return false;
    seen.add(n.text);
    return true;
  }
  // Books keep newest changes first. A generic resume question has no topic keywords.
  const resume =
    /^(?:onde paramos|vamos retomar|o que decidimos|where did we leave off|what did we decide)[?.!]?$/u.test(
      fold(input.trim()),
    );
  if (resume) {
    const recent = visible
      .filter((n) => n.key.startsWith("episode.") && distinct(n))
      .slice(0, 3);
    if (recent.length)
      return [
        ...recent,
        ...visible.filter((n) =>
          ["auto.language", "auto.style"].includes(n.key),
        ),
      ]
        .slice(0, 4)
        .map((n) => ({ key: n.key, text: n.text.slice(0, 220) }));
  }
  return search(visible, input.slice(0, 1800), (key, query) => {
    const aliases = Object.hasOwn(subjects, key) ? subjects[key] : [];
    return (
      (["auto.style", "auto.language"].includes(key) ? 0.5 : 0) +
      (query.some((q) => aliases.includes(q)) ? 2 : 0)
    );
  })
    .filter(distinct)
    .slice(0, 4)
    .map((n) => ({ key: n.key, text: n.text.slice(0, 220) }));
}
