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
      ref.data.value = out.data;
      return out.status;
    },
  };
  const held = { ref, granted: ref.granted, depth: 0 };
  assert.equal(capture([{ ...held, depth: 1 }]).length, 0);
  const hook = capture([held])[0].handlers.beforeRequest;
  async function send(text, id, who = author) {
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
    const out = await hook({ messages }, api, {});
    assert.equal(messages[0].content.length, 2);
    return out?.messages[0].content.at(-1).text;
  }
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
