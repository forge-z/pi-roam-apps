import { Lane } from "./contract.ts";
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
  NO_THING,
  ShareList,
  withAbortSignal,
  until,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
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
  async function privateSession(root: Ctx<PiRoamPrincipal>) {
    const owner = await (await root.get(Things, {})).owner({}, root);
    if (owner !== person) throw Error("Owner required");
    const link = await root.get(SessionAccess, { session, callerKey });
    const rights = await until(link.answer, (v) => v !== undefined, root);
    if (!rights?.ticks.includes("send") || !rights.ticks.includes("read"))
      throw Error("Access denied");
    for (const thing of [NO_THING, rights.agentThing]) {
      const share = await root.get(ShareList, { workspace: session, thing });
      const { rows } = await until(share.list, (v) => v !== undefined, root);
      if (
        !rows.some(
          (r) =>
            r.owner && r.party.kind === "person" && r.party.person === owner,
        ) ||
        rows.some(({ party }) =>
          party.kind === "person"
            ? party.person !== owner
            : party.kind !== "agent" || party.session !== session,
        )
      )
        throw Error("Private session required");
    }
  }
  return {
    launch: ({ conversation, id, tag, text }) =>
      access(async (root, main) => {
        await privateSession(root);
        if (main !== conversation) throw Error("Main changed");
        const { lane } = await (
          await root.get(Lane, { session })
        ).launch({ main, id, tag, text }, root);
        if (lane === main) throw Error("Invalid lane");
        return lane;
      }),
    progress: ({ conversation, tag }) =>
      access(async (root, main) => {
        if (main !== conversation) return;
        await privateSession(root);
        const remote = await root.get(Lane, { session });
        const timeout = AbortSignal.timeout(2500);
        const result = await remote.progress(
          { main, tag },
          withAbortSignal(
            root.abortSignal
              ? AbortSignal.any([root.abortSignal, timeout])
              : timeout,
            root,
          ),
        );
        return result.matched ? result : undefined;
      }),
    privateMain: () =>
      access(async (root, main) => {
        await privateSession(root);
        return main;
      }),
    taskState: () =>
      access(async (root, main) => {
        await privateSession(root);
        const info = await (
          await root.get(SessionControl, { session })
        ).answer({ conversation: main, entries: 1 }, root);
        return { main, idle: info.state === "idle" };
      }),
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
    send: ({ conversation, id, text, tag, task, zip }) =>
      access(async (root, main) => {
        if (task || zip) await privateSession(root);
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
    inspect: ({ conversation, tag, started, task, lane, zip }) =>
      access(async (root, main) => {
        if (main !== conversation) return { kind: "skip" as const };
        if (!task && !lane) {
          const result = await (
            await root.get(Lane, { session })
          ).interactive({ main, tag }, root);
          if (result.kind === "reply") {
            if (zip) await privateSession(root);
            return { kind: "reply" as const, text: result.text };
          }
          return { kind: result.kind };
        }
        const answer = await (
          await root.get(SessionControl, { session })
        ).answer(
          {
            conversation: lane ? (lane as ConversationKey) : main,
            entries: 100,
          },
          root,
        );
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
        if (task || zip) await privateSession(root);
        return { kind: "reply" as const, text: last.text };
      }),
  };
}
