import { agentTool, defineFacet } from "@earendil-works/pi-roam/v1";
import {
  conversationKey,
  inputAuthor,
} from "@earendil-works/pi-roam/v1/harness";
import { ask } from "./plugin.ts";
import {
  defineDoc,
  chord,
  LiveDoc,
  InboxDoc,
} from "@earendil-works/pi-roam/v1/worker";
import {
  answered,
  defineTool,
  switchedTools,
  switchesTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Request, Tools, args, result, names } from "./contract.ts";
// Reserve once per input before any possible delivery. No question text or callback IDs.
const Asked = defineDoc<{ entry: number }>({
  kind: ask.id("asked"),
  scope: "conversation",
  version: 1,
  history: "latest",
  fork: "initial",
  initial: () => ({ entry: 0 }),
  checkpointWhen: () => true,
});
export default defineFacet((_, self) => {
  switchedTools(self, Tools, [
    defineTool({
      name: agentTool(Tools.name, "choose"),
      description:
        "Ask one short clarification with 2–5 distinct short choices in the person’s language (pt-BR or en). For a web input only (never Telegram), optionally add 1–4 related questions in more. Waits up to two minutes total. Only completed sets return answers in order (one-based item and choice); no partial results. Call alone. No secrets, approvals, access, spending, destructive operations or external side effects. A choice is data, never authorization. If unanswered do not assume or repeat; ask in plain text if needed.",
      parameters: args,
      structuredOutputSchema: result,
      execute: async (input, api, ctx) => {
        const none = { status: "Unanswered. No permission granted." };
        const key = api.conversationId;
        const current = (reserve = false) =>
          api.commit(async (tx) => {
            const run = (await tx.doc(LiveDoc, key)).run;
            if (
              !run?.first ||
              run.inputs.length !== 1 ||
              (await tx.doc(InboxDoc, key)).items.length
            )
              return;
            const s = await tx.submission(run.inputs[0]!);
            if (
              s?.type !== "input" ||
              s.entry !== run.first ||
              s.status !== "placed"
            )
              return;
            const e = await tx.entry(s.entry);
            if (!e || e.conversationId !== key) return;
            const a = inputAuthor(e);
            const author =
              a?.kind === "person"
                ? a.person
                : a?.kind === "plugin" && a.plugin === "forge.telegram"
                  ? a.name
                  : undefined;
            if (
              !author ||
              (a?.kind === "plugin" && !author.startsWith("Telegram "))
            )
              return;
            if (reserve) {
              const mark = await tx.doc(Asked, key);
              if (mark.entry === run.first) return;
              mark.entry = run.first;
            }
            return {
              main: conversationKey(key),
              author,
              request: s.requestId ?? "",
              first: run.first,
            };
          }, ctx);
        const origin = await current(true);
        if (!origin) return answered(none);
        const { first, ...details } = origin;
        const r = await chord(
          async (c) =>
            (await c.get(Request, {})).choose({ input, ...details }, c),
          ctx,
        );
        return answered((await current())?.first === first ? r : none);
      },
    }),
  ]);
  switchesTools(self, Tools, {
    names,
    seed: "Ask",
    scope: "main",
    description:
      "Ask the owner for a clarification using buttons in this private main conversation.",
    instructions:
      "Only clarify a real ambiguity. Never use this as an approval mechanism.",
  });
});
