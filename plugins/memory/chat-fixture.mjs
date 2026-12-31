import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import {
  owner,
  testServer,
  testHarness,
  TEST_MODEL_PROVIDER,
} from "@earendil-works/pi-roam/v1/testing";
import {
  fauxAssistantMessage,
  fauxText,
  fauxToolCall,
} from "@earendil-works/pi-roam/v1/worker";

const root = fileURLToPath(new URL("./", import.meta.url));
export async function memoryChat(t, options = {}) {
  const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER] }, ctx);
  let chat;
  t.after(async () => {
    try {
      await chat?.close(ctx);
    } finally {
      await server.close(ctx);
    }
  });
  chat = await testHarness(server, { plugins: [root], ...options }, ctx);
  return { server, chat };
}

export const reply = (text) => fauxAssistantMessage([fauxText(text)]);
export const toolCall = (code) =>
  fauxAssistantMessage([fauxToolCall("codemode", { code })], {
    stopReason: "toolUse",
  });

export async function createAutoBook(server, chat) {
  const principal = await owner(server, ctx);
  const code = `const {book}=await tools.forge__memory__book__make({name:'Testing'});await tools.forge__memory__book__remember({book,key:'memory.auto',text:'on:${principal.person}',source:'test',expected:''});return {book}`;
  chat.respond([toolCall(code), reply("Created.")]);
  await chat.ask("Create a test notebook.", ctx);
  const msg = chat.results()[0].text;
  const { book } = JSON.parse(msg.slice(msg.indexOf("{")));
  const held = await chat.held(book, (t) => t.granted.has("write"), ctx);
  return { principal, book, held };
}
