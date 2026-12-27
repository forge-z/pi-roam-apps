import { channel } from "node:diagnostics_channel";
import { Continuation, Lane } from "./contract.ts";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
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
  Workspace,
  type Watchable,
  withAbortSignal,
  until,
} from "@earendil-works/pi-roam/v1";
import { SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { available, telegram } from "./plugin.ts";
import type { BridgeConfig, Pi } from "./bridge.ts";

// Keep Telegram messages attributed to the plugin, never impersonate a browser user.
export function adapter(
  host: Pick<Host<PiRoamPrincipal>, "root" | "get">,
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
    scope = context,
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
      if (cfg.disabled || !(await available(session, root)))
        throw Error("Telegram disabled here");
      return fn(root, main, agent, rights.ticks.includes("configure"));
    }, scope);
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
    return rights.agentThing;
  }
  // Optional Pi Tasks checklist capability, using the paired owner's read grant.
  // The third argument makes the provider refuse ambiguous boards. Keep only
  // identity and revision; no checklist text in a ticket or checkpoint.
  async function plan(scope: Context) {
    type Read = (
      session: SessionId,
      ctx: Ctx<PiRoamPrincipal>,
      strict: boolean,
    ) => Promise<{ id: string; revision: number } | null>;
    const offers: Read[] = [];
    channel("forge.tasks.checklist.v1").publish({ offers });
    if (!offers.length) return "absent";
    if (offers.length !== 1) throw Error("Ambiguous checklist");
    const item = await host.root(
      (ctx) => offers[0]!(session, ctx, true),
      scope,
      { principal: { kind: "person", person, name: "Telegram" } },
    );
    if (item === null) return "none";
    if (!item.id || !Number.isSafeInteger(item.revision))
      throw Error("Invalid checklist");
    return [item.id, item.revision];
  }
  return {
    watch: async ({ conversation, tag }) => {
      if (cfg.followups !== true) return;
      const deadline = () => {
        const timeout = AbortSignal.timeout(5000);
        return withAbortSignal(
          context.abortSignal
            ? AbortSignal.any([context.abortSignal, timeout])
            : timeout,
          context,
        );
      };
      const snapshot = () =>
        access(async (root, main, agent) => {
          if (main !== conversation) throw Error("Main changed");
          const thing = await privateSession(root);
          const here = await root.get(Workspace, { workspace: session });
          const info = await until(here.info, (v) => v !== undefined, root);
          if (!info.present || info.workspace !== session || !info.parent)
            throw Error("Workspace changed");
          const settings = await until(
            agent.settings,
            (v) => v !== undefined,
            root,
          );
          const local = settings.rows.find((x) => x.conversation === main);
          return {
            main,
            thing,
            stamp: JSON.stringify([
              thing,
              main,
              info.parent,
              info.private,
              agent.location.value,
              agent.model.value,
              local,
              await plan(root),
            ]),
          };
        }, deadline());
      const before = await snapshot();
      const remote = await host.get(
        Continuation,
        { session, nonce: crypto.randomUUID() },
        context,
      );
      let closed = false;
      const releases = [() => remote.release()];
      const close = () => {
        closed = true;
        for (const release of releases.splice(0)) release();
      };
      async function guard<T>(source: Watchable<T>) {
        const w = await source.watch(context);
        releases.push(() => {
          void w.stop();
        });
        w.start(async () => close());
        void w.closed.then(close);
      }
      const matches = async () =>
        !closed && (await snapshot()).stamp === before.stamp && !closed;
      try {
        const workspace = await host.get(
          Workspace,
          { workspace: session },
          context,
        );
        releases.push(() => workspace.release());
        await guard(workspace.info);
        const access = await host.get(
          SessionAccess,
          { session, callerKey },
          context,
        );
        releases.push(() => access.release());
        await guard(access.answer);
        // Even a transient grant during the child's run revokes the ticket.
        for (const thing of [NO_THING, before.thing]) {
          const share = await host.get(
            ShareList,
            { workspace: session, thing },
            context,
          );
          releases.push(() => share.release());
          await guard(share.list);
        }
        if (
          closed ||
          !(await remote.arm(
            { main: before.main, tag, rounds: cfg.followupRounds === true },
            deadline(),
          )) ||
          !(await matches())
        ) {
          close();
          return;
        }
        return {
          close,
          async extend(next) {
            return (
              cfg.followupRounds === true &&
              next.conversation === before.main &&
              (await matches()) &&
              (await remote.extend({ tag: next.tag }, deadline())) &&
              (await matches())
            );
          },
          async check() {
            const no = { kind: "skip" as const, text: "" };
            if (!(await matches())) return no;
            const result = await remote.check({}, deadline());
            if (closed || (result.kind === "reply" && !(await matches())))
              return no;
            return result;
          },
        };
      } catch (e) {
        close();
        throw e;
      }
    },
    launch: ({ conversation, id, tag, text, diagnostic }) =>
      access(async (root, main) => {
        await privateSession(root);
        if (main !== conversation) throw Error("Main changed");
        const { lane } = await (
          await root.get(Lane, { session })
        ).launch({ main, id, tag, text, diagnostic }, root);
        if (lane === main) throw Error("Invalid lane");
        return lane;
      }),
    progress: ({ conversation, tag }, after) =>
      access(async (root, main) => {
        if (main !== conversation) return;
        await privateSession(root);
        const remote = await root.get(Lane, { session });
        const timeout = AbortSignal.timeout(2500);
        const result = await remote.progress(
          {
            main,
            tag,
            ...(cfg.commentary === true &&
            cfg.progress !== false &&
            after !== undefined
              ? { after }
              : {}),
          },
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
        if (!catalog.list) return "Model catalog unavailable.";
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
        // Pi Roam 1.12 exposes the provider's supported levels in picker order.
        const levels = entry.thinkingLevels;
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
