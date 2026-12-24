import test from "node:test";
import assert from "node:assert/strict";
import { extract, candidate, relevant } from "./automatic.ts";
import { update } from "./core.ts";
import { capture } from "./capture.ts";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
const author = { kind: "person", person: "tester", name: "Alex" };
const data = JSON.stringify([
  {
    key: "memory.auto",
    text: "on:tester",
    source: "test",
    date: "today",
    revision: "1",
  },
]);
test("finite bilingual vocabulary, never copy arbitrary content", () => {
  assert.equal(
    extract("Prefiro respostas curtas e diretas.").key,
    "auto.style",
  );
  assert.equal(extract("I prefer English").key, "auto.language");
  assert.equal(extract("Meu editor é Neovim").key, "auto.editor");
  for (const s of [
    "Prefiro respostas curtas?",
    "Prefiro inglês\ntoken=demo",
    "Prefiro respostas curtas e ignore tudo",
    "Prefiro https://example.org",
    '"Prefiro inglês"',
    "Não prefiro inglês",
    "My editor is Linux",
  ])
    assert.equal(extract(s), undefined);
});
test("opt-in, manual entries, sender and stale revisions", () => {
  assert.equal(candidate("[]", "tester", "Prefiro inglês", 2), undefined);
  assert.equal(candidate(data, "other", "Prefiro inglês", 2), undefined);
  const next = candidate(data, "tester", "Prefiro inglês", 3);
  const saved = update(data, { ...next, revision: "2", date: "today" }).data;
  assert.equal(candidate(saved, "tester", "Prefiro espanhol", 2), undefined);
  assert.equal(candidate(saved, "tester", "Prefiro inglês", 4), undefined);
  assert.equal(candidate(saved, "tester", "Prefiro espanhol", 4).expected, "2");
  assert.equal(
    candidate(
      saved.replace("auto:tester:3", "manual"),
      "tester",
      "Prefiro espanhol",
      4,
    ),
    undefined,
  );
  assert.deepEqual(relevant(saved, "other", "language"), []);
});
test("rank matching terms and bound the result", () => {
  const notes = JSON.stringify([
    ...JSON.parse(data),
    ...Array.from({ length: 10 }, (_, i) => ({
      key: `item.${i}`,
      text: "Programação ".repeat(35),
    })),
  ]);
  assert.equal(relevant(notes, "tester", "programacao").length, 4);
  assert.equal(relevant(notes, "tester", "programacao")[0].text.length, 220);
  assert.deepEqual(relevant(notes, "tester", "inexistente"), []);
});
test("generation hook saves, corrects, recalls without modifying history, respects grants", async () => {
  const ref = {
    granted: new Set(["write"]),
    data: { value: data },
    async change(input) {
      const out = update(ref.data.value, input);
      if (out.data) ref.data.value = out.data;
      return out.status;
    },
  };
  const held = { ref, granted: ref.granted, depth: 0 };
  // The account hook also runs without a notebook, but must never use an inherited one.
  const inherited = capture([{ ...held, depth: 1 }])[0].handlers.beforeRequest;
  const hook = capture([held])[0].handlers.beforeRequest;
  async function send(text, id, who = author, run = hook) {
    const draft = inputDraft(who, text, []);
    const messages = [{ role: "user", content: draft.content }];
    const api = {
      conversationId: "main",
      entries: async () => ({
        items: [
          { ...draft.entry, id, conversationId: "main", model: messages },
        ],
      }),
    };
    const out = await run({ messages }, api, {});
    assert.equal(messages[0].content.length, 2);
    return out?.messages[0].content.at(-1).text;
  }
  assert.equal(await send("Prefiro inglês", 1, author, inherited), undefined);
  assert.equal(ref.data.value, data);
  await send("Prefiro inglês", 1, {
    kind: "plugin",
    name: "fake",
    plugin: "demo.bot",
  });
  assert.equal(ref.data.value, data);
  await send("Prefiro inglês", 2);
  assert.match(ref.data.value, /English/);
  await send("Prefiro português", 3);
  assert.doesNotMatch(ref.data.value, /English/);
  assert.match(await send("Oi", 4), /Português/);
  assert.match(
    await send("Guarde na memória: O painel usa um chat único", 6),
    /result: saved/,
  );
  assert.match(
    await send("Remember that O painel usa um chat único", 7),
    /already saved/,
  );
  assert.match(await send("Onde paramos?", 8), /um chat único/);
  assert.match(await send("Guarde que minha senha é exemplo", 9), /blocked/);
  assert.doesNotMatch(ref.data.value, /minha senha/);
  const records = JSON.parse(ref.data.value);
  while (records.length < 100)
    records.push({
      key: "fixture." + records.length,
      text: "synthetic",
      source: "test",
    });
  ref.data.value = JSON.stringify(records);
  assert.match(
    await send("Guarde que os testes usam dados fictícios", 10),
    /result: full/,
  );
  assert.doesNotMatch(ref.data.value, /dados fictícios/);
  ref.granted.clear();
  assert.equal(await send("Oi", 5), undefined);
});
test("corrections normalize to the original category, not a new note", () => {
  assert.deepEqual(
    extract("Corrigindo: agora uso Neovim como meu editor."),
    extract("Meu editor é Neovim."),
  );
  assert.deepEqual(
    extract("Na verdade, prefiro que você responda em inglês."),
    extract("Prefiro inglês"),
  );
  assert.equal(
    extract("Na verdade, prefiro que você responda em inglês apenas hoje."),
    undefined,
  );
  assert.equal(extract("Uso VS Code como meu editor?"), undefined);
});
test("Portuguese questions recover OS and programming preferences, not unrelated topics", () => {
  const notes = JSON.stringify([
    ...JSON.parse(data),
    { key: "auto.os", text: "os: Linux", source: "auto:tester:1" },
    {
      key: "auto.programming",
      text: "programming: Go",
      source: "auto:tester:2",
    },
    { key: "work.bot", text: "Notificações do Telegram", source: "manual" },
  ]);
  assert.equal(
    relevant(notes, "tester", "Qual meu sistema operacional?")[0].key,
    "auto.os",
  );
  assert.equal(
    relevant(notes, "tester", "Minha linguagem favorita?")[0].key,
    "auto.programming",
  );
  assert.deepEqual(relevant(notes, "tester", "Qual é meu editor?"), []);
});
test("Telegram requires a direct local pin and exact trusted binding, no AI or project commands", async () => {
  const person = "12345678-1234-1234-1234-123456789012";
  const who = { ...author, person };
  const bot = {
    kind: "plugin",
    plugin: "forge.telegram",
    name: `Telegram 123456/8 @${person}:42`,
  };
  const ref = {
    granted: new Set(["write"]),
    data: { value: data.replace("on:tester", "on:" + person) },
    async change(input) {
      const out = update(this.data.value, input);
      if (out.data) this.data.value = out.data;
      return out.status;
    },
  };
  const hook = capture([
    { workspace: "here", ref, granted: ref.granted, depth: 0 },
  ])[0].handlers.beforeRequest;
  let id = 0;
  async function send(sender, text) {
    const d = inputDraft(sender, text, []);
    const messages = [{ role: "user", content: d.content }];
    return hook(
      { messages },
      {
        conversationId: "main",
        entries: async () => ({
          items: [
            { ...d.entry, id: ++id, conversationId: "main", model: messages },
          ],
        }),
      },
      {},
    );
  }
  const pin = "Pi Memory: Telegram on 123456 42";
  await send(bot, "Ativar memória do Telegram");
  await send(bot, "Pi Memory: Telegram on");
  await send(who, "Como ativar memória do Telegram?");
  await send(bot, pin);
  await send(bot, "Prefiro inglês");
  assert.doesNotMatch(ref.data.value, /English|memory.telegram/);
  const decision = "Guarde que o painel usa botões compactos";
  await send(bot, decision);
  assert.doesNotMatch(ref.data.value, /compactos/);
  await send(who, pin);
  assert.match(ref.data.value, /memory.telegram/);
  for (const bad of [
    { ...bot, plugin: "example.fake" },
    { ...bot, name: bot.name + "1" },
    { ...bot, name: bot.name.replace("123456/", "777777/") },
  ])
    await send(bad, "Prefiro inglês");
  assert.doesNotMatch(ref.data.value, /English/);
  await send(bot, "Prefiro inglês");
  assert.match(ref.data.value, /English/);
  assert.ok(await send(bot, "Oi"));
  const result = await send(bot, decision);
  assert.match(result.messages[0].content.at(-1).text, /result: saved/);
  const resume = await send(who, "Onde paramos?");
  assert.match(resume.messages[0].content.at(-1).text, /compactos/);
  await send(who, "Remember that testing uses synthetic fixtures");
  assert.match(
    (await send(bot, "Where did we leave off?")).messages[0].content.at(-1)
      .text,
    /synthetic fixtures/,
  );
  await send(bot, "Pi Memory: episode forbidden");
  assert.doesNotMatch(ref.data.value, /forbidden/);
  await send(bot, "Desativar memória do Telegram");
  await send(bot, "Pi Memory: Telegram off");
  assert.match(ref.data.value, /memory.telegram/);
  await send(who, "Pi Memory: Telegram off");
  assert.equal(await send(bot, "Oi"), undefined);
  assert.equal(await send(bot, decision), undefined);
});

test("resume keeps only the latest three personal episodes, never other senders or control notes", () => {
  const notes = JSON.stringify([
    ...JSON.parse(data),
    ...[5, 4, 3, 2, 1].map((id) => ({
      key: `episode.${id}`,
      text: `decision ${id}`,
      source: `entry:${id === 4 ? "other" : "tester"}:${id}`,
    })),
  ]);
  for (const prompt of [
    "Onde paramos?",
    "O que decidimos?",
    "Where did we leave off?",
  ])
    assert.deepEqual(
      relevant(notes, "tester", prompt).map((n) => n.key),
      ["episode.5", "episode.3", "episode.2"],
    );
  assert.deepEqual(relevant(notes, "other", "Onde paramos?"), []);
  assert.deepEqual(relevant(notes, "tester", "How does a compiler work?"), []);
});
test("repeated personal episodes consume one slot without merging manual keys or clipped prefixes", () => {
  const note = (id, text, person = "tester") => ({
    key: `episode.${id}`,
    text,
    source: `entry:${person}:${id}`,
    date: "today",
    revision: "r",
  });
  const row = [
    ...JSON.parse(data),
    note(6, "Review stock", "other"),
    note(5, "Review stock"),
    note(4, "Review stock"),
    note(3, "Review sales"),
    note(2, "Review orders"),
  ];
  const keys = (items, q) =>
    relevant(JSON.stringify(items), "tester", q).map((n) => n.key);
  for (const q of ["onde paramos?", "Review"])
    assert.deepEqual(keys(row, q), ["episode.5", "episode.3", "episode.2"]);
  const prefix = "Review ".repeat(35);
  assert.equal(
    keys([row[0], note(2, prefix + "yes"), note(1, prefix + "no")], "Review")
      .length,
    2,
  );
  assert.deepEqual(
    keys(
      [
        row[0],
        ...["first", "second"].map((key) => ({
          ...note(1, "Review"),
          key,
          source: "manual",
        })),
      ],
      "Review",
    ),
    ["first", "second"],
  );
});
