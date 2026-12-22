import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { levelsFor } from "./models.ts";
import type { Reference } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  type Host,
  type Ctx,
  type PiRoamPrincipal,
  type Context,
  type PersonId,
  type SessionId,
  callerKeyOf,
  until,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess } from "@earendil-works/pi-roam/v1/server";
import {
  SessionControl,
  SessionHere,
  AgentKind,
} from "@earendil-works/pi-roam/v1/sessions";
import { telegram } from "./plugin.ts";
import type { BridgeConfig, Pi } from "./bridge.ts";

// Keep Telegram messages attributed to the plugin, never impersonate a browser user.
export function adapter(
  host: Pick<Host<PiRoamPrincipal>, "root">,
  cfg: BridgeConfig,
  context: Context,
): Pi {
  const session = cfg.session as SessionId,
    person = cfg.person as PersonId;
  const callerKey = callerKeyOf({ kind: "person", person });
  async function access<T>(
    fn: (
      root: Ctx<PiRoamPrincipal>,
      main: ConversationKey,
      agent: Reference<typeof AgentKind.contract>,
      canConfigure: boolean,
    ) => Promise<T>,
  ) {
    return host.root(async (root) => {
      const link = await root.get(SessionAccess, { session, callerKey });
      const rights = await until(link.answer, (v) => v !== undefined, root);
      if (!rights?.ticks.includes("send") || !rights.ticks.includes("read"))
        throw Error("Session access denied");
      const agent = await root.get(AgentKind.contract, {
        workspace: session,
        thing: rights.agentThing,
      });
      const main = await until(agent.main, (v) => v !== undefined, root);
      if (!main) throw Error("Session not ready");
      return fn(root, main, agent, rights.ticks.includes("configure"));
    }, context);
  }
  return {
    models: (pick) =>
      access(async (root, main, agent, configure) => {
        if (!configure || !agent.setModel)
          return "Configure permission required.";
        const catalog = await root.get(SessionModels, {
          workspace: session,
          agents: "own",
        });
        await until(catalog.complete, (v) => v === true, root);
        if (!catalog.list || !catalog.definition)
          return "Model catalog unavailable.";
        const rows = await catalog.list({}, root);
        const current = await until(agent.model, (v) => v !== undefined, root);
        const version = JSON.stringify([main, current]);
        if (pick && pick.expected !== version)
          return "Session changed. Reopen the picker.";
        const target = pick ?? current;
        const group = rows.find((g) => g.provider === target?.provider);
        const entry = group?.models.find((m) => m.model === target?.model);
        const providers = rows
          .filter((g) => g.models.length)
          .map((g) => ({
            id: g.provider,
            name: g.name || g.providerName,
            models: g.models.map((m) => ({
              id: m.model,
              name: m.name || m.model,
            })),
          }));
        if (!group || !entry)
          return pick
            ? "Model no longer available."
            : { current, version, providers, levels: [] };
        const key = { provider: group.provider, model: entry.model };
        const definition = (await catalog.definition(key, root)) as Parameters<
          typeof levelsFor
        >[0];
        const levels = [...levelsFor(definition)];
        if (!pick) return { current, version, levels, providers };
        if (
          pick.effort !== undefined &&
          (current?.provider !== key.provider ||
            current?.model !== key.model ||
            !levels.some((l) => l === pick.effort))
        )
          return "Unsupported thinking level.";
        const thinking =
          levels.find((l) => l === (pick.effort ?? current?.thinking)) ??
          levels[0];
        if (!thinking) return "Model unavailable.";
        const model = { ...key, thinking };
        if (
          (await until(agent.main, (v) => v !== undefined, root)) !== main ||
          JSON.stringify(
            await until(agent.model, (v) => v !== undefined, root),
          ) !== JSON.stringify(current)
        )
          return "Session changed. Reopen the picker.";
        const link = await root.get(SessionAccess, { session, callerKey });
        if (
          !(
            await until(link.answer, (v) => v !== undefined, root)
          )?.ticks.includes("configure")
        )
          return "Configure permission required.";
        await agent.setModel({ conversation: main, model }, root);
        return {
          current: model,
          version: JSON.stringify([main, model]),
          levels,
          providers,
        };
      }),
    main: () => access(async (_, main) => main),
    send: ({ conversation, id, text, tag }) =>
      access(async (root, main) => {
        if (main !== conversation) throw Error("Main changed");
        await (
          await root.get(SessionControl, { session })
        ).send(
          {
            conversation: main,
            author: { kind: "plugin", plugin: telegram.name, name: tag },
            requestId: id,
            text,
          },
          root,
        );
      }),
    inspect: ({ conversation, tag, started }) =>
      access(async (root, main) => {
        if (main !== conversation) return { kind: "skip" as const };
        const answer = await (
          await root.get(SessionControl, { session })
        ).answer({ conversation: main, entries: 100 }, root);
        if (answer.state === "working") return { kind: "wait" as const };
        const last = answer.answers.at(-1);
        if (
          !last ||
          last.author?.kind !== "plugin" ||
          last.author.plugin !== telegram.name ||
          last.author.name !== tag
        )
          return last && last.at >= started
            ? { kind: "skip" as const }
            : { kind: "wait" as const };
        const present = await root.get(SessionHere, { session });
        const list = await until(present.list, (v) => v !== undefined, root);
        return {
          kind: "reply" as const,
          text: last.text,
          present: list.rows.some((row) => row.person === person),
        };
      }),
  };
}
