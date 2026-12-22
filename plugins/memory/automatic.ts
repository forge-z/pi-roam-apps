import { concepts, similarity } from "./concepts.ts";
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
const words = (s: string) =>
  new Set(
    (fold(s).match(/[a-z0-9]{3,}/g) ?? []).filter(
      (w) =>
        ![
          "que",
          "para",
          "com",
          "por",
          "uma",
          "dos",
          "das",
          "como",
          "meu",
          "minha",
          "qual",
          "what",
          "the",
          "for",
          "and",
          "this",
          "you",
          "are",
          "your",
          "can",
          "use",
        ].includes(w),
    ),
  );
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
  const query = words(input.slice(0, 1800));
  const vector = concepts(input.slice(0, 1800));
  function score(n: Note) {
    if (
      n.key === AUTO ||
      ((n.key.startsWith("episode.") || n.key.startsWith("procedure.")) &&
        !n.source.startsWith(`entry:${person}:`)) ||
      n.key.startsWith("memory.") ||
      (n.key.startsWith("auto.") && !n.source.startsWith(`auto:${person}:`))
    )
      return 0;
    const tokens = words(`${n.key} ${n.text}`);
    let points = ["auto.style", "auto.language"].includes(n.key) ? 1 : 0;
    const synonyms = Object.hasOwn(subjects, n.key) ? subjects[n.key] : [];
    for (const word of query) {
      if (tokens.has(word) || synonyms.includes(word)) points += 2;
      else if (
        word.length >= 5 &&
        [...tokens].some(
          (t) => t.length >= 5 && (t === word + "s" || word === t + "s"),
        )
      )
        points++;
    }
    return points + similarity(vector, n.key + " " + n.text);
  }
  return notes
    .map((n) => ({ n, points: score(n) }))
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points)
    .slice(0, 4)
    .map(({ n }) => ({ key: n.key, text: n.text.slice(0, 220) }));
}
