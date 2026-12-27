import {
  CompactionEntry,
  SystemEntry,
  type FacetHost,
  type PiRoamPrincipal,
  type FacetSelf,
  ToolResultEntry,
  AssistantEntry,
  contribute,
  allow,
  constant,
  deny,
  type Context,
} from "@earendil-works/pi-roam/v1";
import {
  conversationKey,
  inputAuthor,
  conversationId,
} from "@earendil-works/pi-roam/v1/harness";
import {
  type ToolCall,
  type Extension,
  WorkerRuntime,
  chord,
  ProviderDoc,
  LiveDoc,
  hook,
  GenerationTask,
  CompactionTask,
  defineExtension,
  type HookApi,
} from "@earendil-works/pi-roam/v1/worker";
import {
  HarnessPlugins,
  SessionHarness,
  type OpenHarness,
  SessionSettings,
  thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ModelProviderCode } from "@earendil-works/pi-roam/v1/worker/providers";
import { type ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { Router, Pins, Access, auto } from "./route.ts";
import { fallback, available } from "./plugin.ts";
import { routed, type Ticket } from "./routing.ts";
import { interactive } from "./core.ts";

export function routerWorker(
  host: FacetHost<PiRoamPrincipal>,
  part: FacetSelf,
  guard: (
    runtime: WorkerRuntime,
    opened: () => OpenHarness | undefined,
  ) => Extension,
) {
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
      guard(self.registry(WorkerRuntime).value, () => harness.value),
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
    {
      admit: (_, p) =>
        constant(p.kind === "server" ? allow({}) : deny("Server only")),
      untraced: true,
    },
  );
}
