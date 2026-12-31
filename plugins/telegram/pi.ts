import { channel } from "node:diagnostics_channel";
import { Continuation, Lane } from "./contract.ts";
import { matchesTag } from "./progress.ts";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
  type Host,
  type Contract,
  type ParamsOf,
  type Reference,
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
  const accessLink = (root: Ctx<PiRoamPrincipal>) =>
    root.get(SessionAccess, { session, callerKey });
  const defined = <T>(source: Watchable<T>, root: Ctx<PiRoamPrincipal>) =>
    until(source, (value) => value !== undefined, root);
  async function requireAccess(root: Ctx<PiRoamPrincipal>, message: string) {
    const rights = await defined((await accessLink(root)).answer, root);
    if (!rights?.ticks.includes("send") || !rights.ticks.includes("read"))
      throw Error(message);
    return rights;
  }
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
      const rights = await requireAccess(root, "Session access denied");
      const agent = await root.get(AgentKind.contract, {
        workspace: session,
        thing: rights.agentThing,
      });
      const main = await defined(agent.main, root);
      if (!main) throw Error("Session not ready");
      if (cfg.disabled || !(await available(session, root)))
        throw Error("Telegram disabled here");
      return fn(root, main, agent, rights.ticks.includes("configure"));
    }, scope);
  }
  async function privateSession(root: Ctx<PiRoamPrincipal>) {
    const owner = await (await root.get(Things, {})).owner({}, root);
    if (owner !== person) throw Error("Owner required");
    const rights = await requireAccess(root, "Access denied");
    for (const thing of [NO_THING, rights.agentThing]) {
      const share = await root.get(ShareList, { workspace: session, thing });
      const { rows } = await defined(share.list, root);
      let hasOwner = false;
      for (const { party, owner: isOwner } of rows) {
        if (party.kind === "agent" && party.session === session) continue;
        if (party.kind !== "person" || party.person !== owner)
          throw Error("Private session required");
        if (isOwner) hasOwner = true;
      }
      if (!hasOwner) throw Error("Private session required");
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
    return { id: item.id, revision: item.revision };
  }
  return {
    watch: async ({ conversation, tag }) => {
      if (cfg.followups !== true) return;
      const deadline = () =>
        withAbortSignal(AbortSignal.timeout(5000), context);
      const snapshot = () =>
        access(async (root, main, agent) => {
          if (main !== conversation) throw Error("Main changed");
          const thing = await privateSession(root);
          const here = await root.get(Workspace, { workspace: session });
          const info = await defined(here.info, root);
          if (!info.present || info.workspace !== session || !info.parent)
            throw Error("Workspace changed");
          const settings = await defined(agent.settings, root);
          const local = settings.rows.find((x) => x.conversation === main);
          const board = await plan(root);
          return {
            main,
            thing,
            revision: typeof board === "string" ? undefined : board.revision,
            stamp: JSON.stringify([
              thing,
              main,
              info.parent,
              info.private,
              agent.location.value,
              agent.model.value,
              local,
              typeof board === "string" ? board : [board.id],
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
      async function guard<C extends Contract, T>(
        contract: C,
        params: ParamsOf<C>,
        source: (ref: Reference<C>) => Watchable<T>,
      ) {
        const ref = await host.get(contract, params, context);
        releases.push(() => ref.release());
        const w = await source(ref).watch(context);
        releases.push(() => {
          void w.stop();
        });
        w.start(async () => close());
        void w.closed.then(close);
      }
      const valid = (now: typeof before, inline = false) => {
        return (
          !closed &&
          now.stamp === before.stamp &&
          (inline || now.revision === before.revision)
        );
      };
      const matches = async () => !closed && valid(await snapshot());
      try {
        await guard(Workspace, { workspace: session }, (ref) => ref.info);
        await guard(SessionAccess, { session, callerKey }, (ref) => ref.answer);
        // Even a transient grant during the child's run revokes the ticket.
        for (const thing of [NO_THING, before.thing])
          await guard(
            ShareList,
            { workspace: session, thing },
            (ref) => ref.list,
          );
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
            // The original answer can advance its own checklist. A later
            // follow-up still requires the original revision as well as identity.
            if (closed) return no;
            const start = await snapshot();
            if (!valid(start, true)) return no;
            const result = await remote.check({}, deadline());
            const inline = result.kind === "inline";
            if (!valid(start, inline) || !valid(await snapshot(), inline))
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
        const scope = withAbortSignal(AbortSignal.timeout(2500), root);
        const commentary = cfg.commentary === true && cfg.progress !== false;
        const result = await remote.progress(
          commentary && after !== undefined
            ? { main, tag, after }
            : { main, tag },
          scope,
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
        const current = await defined(agent.model, root);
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
        const { effort = current?.thinking } = pick;
        const level = levels.find((l) => l === effort);
        if (
          pick.effort !== undefined &&
          (current?.provider !== key.provider ||
            current?.model !== key.model ||
            level === undefined)
        )
          return "Unsupported thinking level.";
        const thinking = level ?? levels[0];
        if (!thinking) return "Model unavailable.";
        const model = { ...key, thinking };
        if (
          (await defined(agent.main, root)) !== main ||
          JSON.stringify(await defined(agent.model, root)) !==
            JSON.stringify(current)
        )
          return "Session changed. Reopen the picker.";
        const link = await accessLink(root);
        if (!(await defined(link.answer, root))?.ticks.includes("configure"))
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
        if (!last || !matchesTag(last.author, tag))
          return last && last.at >= started
            ? { kind: "skip" as const }
            : { kind: "wait" as const };
        if (task || zip) await privateSession(root);
        return { kind: "reply" as const, text: last.text };
      }),
  };
}
