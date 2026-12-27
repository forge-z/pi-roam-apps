import { observe } from "./observe.ts";
import { final, pulse } from "./turn.ts";
import {
  allow,
  constant,
  defineFacet,
  deny,
  until,
  type Context,
  type NativeWatchable,
} from "@earendil-works/pi-roam/v1";
import {
  conversationId,
  conversationKey,
  inputDraft,
  type ConversationKey,
} from "@earendil-works/pi-roam/v1/harness";
import { summarize } from "./progress.ts";
import { AgentDoc, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import {
  SessionHarness,
  SessionSettings,
  type OpenHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { Lane } from "./contract.ts";
import { telegram } from "./plugin.ts";
export default defineFacet((host) => {
  observe(host);
  host.serve(
    Lane,
    (_, __, ___, self) => {
      const harness = self.registry(SessionHarness),
        settings = self.registry(SessionSettings);
      return {
        interactive: async ({ main, tag }, ctx) => {
          const opened = harness.value;
          if (!opened || opened.closing) throw Error("Unavailable");
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          if (!conv) throw Error("Unavailable");
          return conv.commit(async (tx) => {
            const live = await tx.doc(LiveDoc, conv.id);
            const result = live.run
              ? { kind: "wait" as const, text: "" }
              : await final(tx, conv.id, tag);
            const current = settings.value;
            if (
              !current?.known ||
              current.ended ||
              current.main !== main ||
              opened.closing
            )
              throw Error("Unavailable");
            return result;
          }, ctx);
        },
        progress: async ({ main, tag, after }, ctx) => {
          const opened = harness.value;
          const active = () =>
            !opened?.closing &&
            settings.value?.known &&
            !settings.value.ended &&
            settings.value.main === main;
          if (!opened || !active()) throw Error("Unavailable");
          const conv = await opened.durable.conversation(
            conversationId(main),
            ctx,
          );
          if (!conv) throw Error("Unavailable");
          return conv.commit(async (tx) => {
            const live = await tx.doc(LiveDoc, conv.id);
            const result = await pulse(tx, conv.id, live.run, tag, after);
            return active() ? result : summarize([], tag);
          }, ctx);
        },
        launch: async (input, ctx) => {
          const opened = await until(harness, (v) => v !== undefined, ctx);
          if (!opened) throw Error("Unavailable");
          return launch(opened, settings, input, ctx);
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
export async function launch(
  opened: OpenHarness,
  settings: NativeWatchable<SessionSettings | null | undefined>,
  {
    main,
    id,
    tag,
    text,
    diagnostic,
  }: {
    main: ConversationKey;
    id: string;
    tag: string;
    text: string;
    diagnostic?: boolean;
  },
  ctx: Context,
) {
  await opened.ready(ctx);
  const known = await until(settings, (v) => v !== undefined, ctx);
  if (!known?.known || known.ended || known.main !== main || opened.closing)
    throw Error("Main changed");
  const own = known.conversations.get(main);
  if (
    own?.archived ||
    own?.reply ||
    own?.location !== undefined ||
    own?.tools !== undefined ||
    own?.name
  )
    throw Error("Unsupported session overrides");
  const draft = inputDraft(
    { kind: "plugin", plugin: telegram.name, name: tag },
    text,
    [],
  );
  // Fresh, not forked. No transcript or queued inputs. Refuse custom filters rather than widen them.
  const lane = await opened.durable.commit(async (tx) => {
    const source = await tx.doc(AgentDoc, conversationId(main));
    if (
      source.tools !== undefined ||
      source.extensions !== undefined ||
      source.cwd !== undefined ||
      source.modelTools !== undefined ||
      !source.model
    )
      throw Error("Unsupported agent settings");
    const created = await tx.createConversation({
      ownership: { kind: "ownerless" },
    });
    const target = await tx.doc(AgentDoc, created.id);
    if (
      target.model?.provider !== source.model.provider ||
      target.model?.modelId !== source.model.modelId ||
      target.thinkingLevel !== source.thinkingLevel
    )
      throw Error("Model changed");
    if (diagnostic) {
      target.tools = [];
      target.maxTurns = 1;
    } else if (source.maxTurns !== undefined) target.maxTurns = source.maxTurns;
    if (source.instructions !== undefined)
      target.instructions = source.instructions;
    if (settings.value !== known || opened.closing)
      throw Error("Settings changed");
    return created.id;
  }, ctx);
  const conv = await opened.durable.conversation(lane, ctx);
  if (!conv) throw Error("Unavailable");
  await conv.commit(async (tx) => {
    const source = await tx.doc(AgentDoc, conversationId(main)),
      target = await tx.doc(AgentDoc, lane);
    if (diagnostic && source.tools !== undefined)
      throw Error("Settings changed");
    const expected = diagnostic
      ? { ...source, tools: [], maxTurns: 1 }
      : source;
    for (const key of [
      "tools",
      "extensions",
      "modelTools",
      "cwd",
      "instructions",
      "maxTurns",
      "thinkingLevel",
      "model",
    ] as const)
      if (JSON.stringify(expected[key]) !== JSON.stringify(target[key]))
        throw Error("Settings changed");
    await conv.admit(tx, { ...draft, requestId: "forge.telegram:cron:" + id });
    if (settings.value !== known || opened.closing)
      throw Error("Settings changed");
  }, ctx);
  return { lane: conversationKey(lane) };
}
