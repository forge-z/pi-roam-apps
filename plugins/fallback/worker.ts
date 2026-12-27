import { routerWorker } from "./router-worker.ts";
import { createHash } from "node:crypto";
import {
  allow,
  constant,
  defineFacet,
  deny,
  AssistantEntry,
  ToolResultEntry,
  SystemEntry,
} from "@earendil-works/pi-roam/v1";
import {
  conversationId,
  inputAuthor,
} from "@earendil-works/pi-roam/v1/harness";
import {
  WorkerRuntime,
  AgentDoc,
  InboxDoc,
  LiveDoc,
  CompactionTask,
  GenerationTask,
  ToolTask,
  hook,
  defineExtension,
  defineDoc,
  type HookApi,
} from "@earendil-works/pi-roam/v1/worker";
import {
  SessionHarness,
  SessionSettings,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate, type Signal } from "./contract.ts";
import { fallback, available } from "./plugin.ts";
import { exhausted, interactive } from "./core.ts";
const target = (provider: string, model: string) =>
  createHash("sha256")
    .update(JSON.stringify([provider, model]))
    .digest("hex");
const Recovery = defineDoc<{ id: number; target: string }>({
  kind: fallback.id("recovery"),
  scope: "conversation",
  version: 1,
  history: "latest",
  fork: "initial",
  initial: () => ({ id: 0, target: "" }),
  checkpointWhen: () => true,
});
async function recovering(api: HookApi, ctx: Parameters<HookApi["agent"]>[0]) {
  const mark = await api.snapshot(Recovery, api.conversationId, ctx);
  if (!mark?.id) return false;
  const live = await api.snapshot(LiveDoc, api.conversationId, ctx);
  return live?.run?.inputs.some((id) => id === mark.id) ? mark : undefined;
}
const guard: Parameters<typeof routerWorker>[2] = (runtime, open) => {
  const enabled = (ctx: Parameters<HookApi["agent"]>[0]) =>
    runtime.host
      .root((root) => available(runtime.session, root), ctx)
      .catch(() => false);
  return defineExtension({
    name: fallback.id("guard"),
    hooks: [
      hook(GenerationTask, {
        async beforeRequest({ messages }, api, ctx) {
          const mark = await recovering(api, ctx);
          if (!mark) return;
          const { model } = await api.agent(ctx);
          // Returning empty messages (or throwing from a hook) still sends a
          // provider request in 1.12. Abort only this recovery generation.
          if (
            !model ||
            mark.target !== target(model.provider, model.modelId) ||
            !(await enabled(ctx))
          ) {
            await open()?.durable.abortTask(api.taskId, ctx);
            return { messages: [] };
          }
          const names = new Set(
            messages.flatMap((m) =>
              m.role === "system"
                ? (m.toolsAdded?.map((t) => t.name) ?? [])
                : [],
            ),
          );
          return {
            messages: [
              ...messages,
              {
                role: "system" as const,
                timestamp: api.now(),
                content:
                  "Answer only from the existing conversation and committed results. Do not repeat actions or call tools. Report missing work and uncertainties to the owner.",
                toolsRemoved: [...names].map((name) => ({ name })),
              },
            ],
          };
        },
      }),
      hook(CompactionTask, {
        async beforeCompact(_, api, ctx) {
          if ((await recovering(api, ctx)) && !(await enabled(ctx)))
            return { kind: "decline" as const };
        },
      }),
      hook(ToolTask, {
        async beforeTool(_, api, ctx) {
          if (await recovering(api, ctx))
            return { block: "Answer-only recovery" };
        },
        async afterTool(_, result, api, ctx) {
          if (await recovering(api, ctx))
            return { ...result, control: { terminate: true } };
        },
      }),
    ],
  });
};
const none: Signal = { status: "unavailable", source: "", revision: "" };
export default defineFacet((host, part) => {
  routerWorker(host, part, guard);
  host.serve(
    Gate,
    (_, __, ___, self) => {
      const runtime = self.registry(WorkerRuntime),
        harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        check: async (
          { main, choice, owner, expected, expires },
          ctx,
        ): Promise<Signal> => {
          const opened = harness.value;
          if (!opened || opened.closing) return none;
          await opened.ready(ctx);
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          const { host, session } = runtime.value;
          if (
            !conv ||
            !(await host.root((root) => available(session, root), ctx))
          )
            return none;
          return conv.commit(async (tx) => {
            const live = await tx.doc(LiveDoc, conv.id),
              f = live.runFailure;
            if (
              live.run ||
              live.tools?.length ||
              live.nestedTools?.length ||
              live.compactions?.length ||
              f?.reason !== "model_error" ||
              !exhausted(f.detail) ||
              f.inputs.length !== 1 ||
              !f.first ||
              (await tx.doc(InboxDoc, conv.id)).items.length
            )
              return none;
            const input = await tx.submission(f.inputs[0]!);
            if (
              input?.type !== "input" ||
              input.status !== "unanswered" ||
              input.entry !== f.first
            )
              return none;
            const [last, ...entries] = (
              await tx.scanEntries(
                { conversationId: conv.id, order: "descending" },
                200,
              )
            ).items;
            const error = last?.model?.[0];
            if (
              !last ||
              !AssistantEntry.is(last) ||
              error?.role !== "assistant" ||
              error.stopReason !== "error" ||
              error.content.length ||
              error.errorMessage !== f.detail
            )
              return none;
            const results = new Map<string, string>();
            let matched = false;
            for (const e of entries) {
              if (e.id === f.first) {
                const a = inputAuthor(e);
                matched = interactive(a, owner, input.requestId);
                break;
              }
              const m = e.model?.[0];
              if (SystemEntry.is(e)) continue;
              if (
                ToolResultEntry.is(e) &&
                m?.role === "toolResult" &&
                !m.isError &&
                !results.has(m.toolCallId)
              ) {
                results.set(m.toolCallId, m.toolName);
                continue;
              }
              if (
                !AssistantEntry.is(e) ||
                m?.role !== "assistant" ||
                m.stopReason !== "toolUse" ||
                !results.size
              )
                return none;
              for (const c of m.content)
                if (c.type === "toolCall") {
                  if (results.get(c.id) !== c.name) return none;
                  results.delete(c.id);
                }
              if (results.size) return none;
            }
            if (!matched || results.size) return none;
            const agent = await tx.doc(AgentDoc, conv.id),
              known = settings.value;
            if (
              !known?.known ||
              known.ended ||
              known.main !== main ||
              opened.closing ||
              agent.extensions !== undefined
            )
              return none;
            const current = known.conversations.get(main)?.model ?? known.model;
            if (
              current?.provider !== choice.provider ||
              current.model !== choice.model ||
              current.thinking !== choice.thinking ||
              agent.model?.provider !== choice.provider ||
              agent.model.modelId !== choice.model
            )
              return none;
            const source = error.model;
            if (source === choice.model)
              return { ...none, source, status: "switch" };
            const revision = createHash("sha256")
              .update(JSON.stringify([main, last.id, f.taskId, choice, agent]))
              .digest("hex");
            if (expected === undefined)
              return { status: "ready", source, revision };
            if (expected !== revision || !expires || !(expires > Date.now()))
              return none;
            const mark = await tx.doc(Recovery, conv.id);
            mark.target = target(choice.provider, choice.model);
            mark.id = await conv.admit(tx, {
              type: "continue",
              requestId: "forge.fallback:" + f.taskId,
            });
            return { ...none, status: "started", source };
          }, ctx);
        },
      };
    },
    {
      admit: (_, p) =>
        constant(p.kind === "server" ? allow({}) : deny("Server only")),
      untraced: true,
    },
  );
});
