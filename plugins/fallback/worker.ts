import {
  allow,
  constant,
  contribute,
  defineFacet,
  deny,
  AssistantEntry,
  CompactionEntry,
  ToolResultEntry,
  SystemEntry,
  type Context,
  type PiRoamPrincipal,
  type RegistryValue,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import {
  conversationId,
  conversationKey,
  inputAuthor,
} from "@earendil-works/pi-roam/v1/harness";
import {
  WorkerRuntime,
  AgentDoc,
  InboxDoc,
  LiveDoc,
  ProviderDoc,
  chord,
  CompactionTask,
  GenerationTask,
  ToolTask,
  hook,
  defineExtension,
  defineDoc,
  type HookApi,
  type ToolCall,
} from "@earendil-works/pi-roam/v1/worker";
import {
  HarnessPlugins,
  SessionHarness,
  SessionSettings,
  thingHarness,
  type OpenHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import type { ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Router, Pins, Access, auto } from "./route.ts";
import { routed, type Ticket } from "./routing.ts";
import { Gate, type Signal } from "./contract.ts";
import { fallback, available } from "./plugin.ts";
import { exhausted, fingerprint, interactive } from "./core.ts";
const Recovery = defineDoc<{ id: number; target: string }>({
  kind: fallback.id("recovery"),
  scope: "conversation",
  version: 1,
  history: "latest",
  fork: "initial",
  initial: () => ({ id: 0, target: "" }),
  checkpointWhen: () => true,
});
async function recovering(api: HookApi, ctx: Context) {
  const mark = await api.snapshot(Recovery, api.conversationId, ctx);
  if (!mark?.id) return false;
  const live = await api.snapshot(LiveDoc, api.conversationId, ctx);
  return live?.run?.inputs.some((id) => id === mark.id) ? mark : undefined;
}
function guard(
  runtime: WorkerRuntime,
  harness: RegistryValue<OpenHarness | undefined>,
) {
  const enabled = (ctx: Context) =>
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
            mark.target !== fingerprint(model.provider, model.modelId) ||
            !(await enabled(ctx))
          ) {
            await harness.value?.durable.abortTask(api.taskId, ctx);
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
}
const none: Signal = { status: "unavailable", source: "", revision: "" };
const serverOnly = {
  admit: (_: { session: SessionId }, p: PiRoamPrincipal) =>
    constant(p.kind === "server" ? allow({}) : deny("Server only")),
  untraced: true,
} as const;
export default defineFacet((host, part) => {
  // Per worker. The provider session is conversation-local. Compaction has
  // no onPayload hook in 1.12.0 and can never use the alternate.
  const tickets = new Map<string, Ticket>();
  let switched: number | undefined;
  contribute(host, fallback.id("routing"), (self) => {
    const harness = self.registry(SessionHarness),
      settings = self.registry(SessionSettings);
    async function issue(api: HookApi, ctx: Context, generation: boolean) {
      const { model } = await api.agent(ctx);
      if (model?.modelId !== auto) return;
      const session = (await api.snapshot(ProviderDoc, api.conversationId, ctx))
        ?.sessionId;
      if (!session) return;
      const key = (generation ? "g" : "c") + session;
      const live = async () =>
        (await api.snapshot(LiveDoc, api.conversationId, ctx))?.run;
      const first = generation ? (await live())?.first : undefined;
      const ticket: Ticket = {
        models: api.models,
        usingReserve: () => !!first && first === switched,
        switchToReserve: () => {
          switched = first;
        },
        policy: () =>
          chord(
            async (root) =>
              (await root.get(Access, {})).resolve(
                { provider: model.provider as ProviderId },
                root,
              ),
            ctx,
          ),
        eligible: async (plan) => {
          const known = settings.value,
            opened = harness.value;
          if (
            !first ||
            !opened ||
            opened.closing ||
            !known?.known ||
            known.ended ||
            known.main !== plan.main ||
            conversationKey(api.conversationId) !== plan.main ||
            known.model?.provider !== model.provider ||
            known.model.model !== auto
          )
            return;
          const run = await live();
          if (!run || run.first !== first || run.inputs.length !== 1) return;
          const submission = await opened.durable.submission(
            run.inputs[0]!,
            ctx,
          );
          const input = await submission?.status(ctx);
          if (
            input?.type !== "input" ||
            input.status !== "placed" ||
            input.entry !== first
          )
            return;
          const records = await api.entries(
            { minEntryId: first, order: "ascending" },
            200,
            undefined,
            ctx,
          );
          const [entry, ...tail] = records.items;
          if (
            records.next ||
            entry?.id !== first ||
            !(
              entry.model?.[0]?.timestamp &&
              entry.model[0].timestamp >= plan.since
            ) ||
            !interactive(inputAuthor(entry), plan.owner, input.requestId)
          )
            return;
          const calls: ToolCall[] = [];
          const pending = new Map<string, string>();
          for (const e of tail) {
            if (SystemEntry.is(e) || CompactionEntry.is(e)) continue;
            const m = e.model?.[0];
            if (
              AssistantEntry.is(e) &&
              m?.role === "assistant" &&
              m.stopReason === "toolUse" &&
              !pending.size
            ) {
              for (const call of m.content)
                if (call.type === "toolCall") {
                  if (pending.has(call.id)) return;
                  calls.push(call);
                  pending.set(call.id, call.name);
                }
              if (!pending.size) return;
            } else if (
              ToolResultEntry.is(e) &&
              m?.role === "toolResult" &&
              !m.isError &&
              pending.get(m.toolCallId) === m.toolName
            )
              pending.delete(m.toolCallId);
            else return;
          }
          if (!pending.size && settings.value === known) return calls;
        },
      };
      tickets.set(key, ticket);
      ctx.abortSignal?.addEventListener(
        "abort",
        () => {
          if (tickets.get(key) === ticket) tickets.delete(key);
        },
        { once: true },
      );
    }
    self.contribute(HarnessPlugins, [
      guard(self.registry(WorkerRuntime).value, harness),
      defineExtension({
        name: fallback.id("bind"),
        hooks: [
          hook(GenerationTask, {
            async beforeRequest(_, api, ctx) {
              await issue(api, ctx, true);
            },
          }),
          hook(CompactionTask, {
            async beforeCompact(_, api, ctx) {
              await issue(api, ctx, false);
            },
          }),
        ],
      }),
    ]);
  });
  thingHarness(part, Router);
  part.contribute(ModelProviderCode, [
    {
      kind: Router.name,
      load: async () => ({
        id: auto,
        name: "Pi Fallback",
        auth: { apiKey: { name: auto, resolve: async () => ({ auth: {} }) } },
        getModels: () => [],
        stream() {
          throw Error("Simple only");
        },
        streamSimple(_model, context, options) {
          const key = (options?.onPayload ? "g" : "c") + options?.sessionId;
          const ticket = tickets.get(key);
          tickets.delete(key);
          return routed(ticket, context, options);
        },
      }),
    },
  ]);
  host.serve(
    Pins,
    (_, __, ___, self) => {
      const runtime = self.registry(WorkerRuntime),
        harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        prepare: async ({ main, primary, reserve }, ctx) => {
          const opened = harness.value;
          if (!opened || opened.closing) throw Error("Not ready");
          await opened.ready(ctx);
          const check = async () => {
            const { host, session } = runtime.value;
            if (!(await host.root((root) => available(session, root), ctx)))
              throw Error("Fallback disabled here");
          };
          await check();
          const agent = opened.objects?.agent;
          if (!agent?.addAgent || !agent.archiveAgent)
            throw Error("Agent unavailable");
          // ModelsInUse loads only models named in native settings. Two empty,
          // archived selections retain the definitions across worker restarts.
          const pair = await opened.durable.commit(async (tx) => {
            const current = settings.value;
            if (
              !current?.known ||
              current.main !== main ||
              current.ended ||
              current.model?.provider !== primary.provider ||
              current.model.model !== primary.model ||
              (await tx.doc(LiveDoc, conversationId(main))).run
            )
              throw Error("Wait for idle");
            const pin = async () =>
              conversationKey(
                (
                  await tx.createConversation({
                    ownership: { kind: "ownerless" },
                  })
                ).id,
              );
            return { a: await pin(), b: await pin() };
          }, ctx);

          for (const [conversation, r] of [
            [pair.a, primary],
            [pair.b, reserve],
          ] as const) {
            await check();
            await agent.addAgent(
              {
                conversation,
                name: "fallback-pin-" + conversation,
                model: { ...r, thinking: "off" },
                tools: [],
                location: null,
              },
              ctx,
            );
            await agent.archiveAgent({ conversation, archived: true }, ctx);
          }
          return pair;
        },
      };
    },
    serverOnly,
  );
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
            const revision = fingerprint(
              main,
              last.id,
              f.taskId,
              choice,
              agent,
            );
            if (expected === undefined)
              return { status: "ready", source, revision };
            if (expected !== revision || !expires || !(expires > Date.now()))
              return none;
            const mark = await tx.doc(Recovery, conv.id);
            mark.target = fingerprint(choice.provider, choice.model);
            mark.id = await conv.admit(tx, {
              type: "continue",
              requestId: "forge.fallback:" + f.taskId,
            });
            return { ...none, status: "started", source };
          }, ctx);
        },
      };
    },
    serverOnly,
  );
});
