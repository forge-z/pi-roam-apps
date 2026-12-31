import { channel } from "node:diagnostics_channel";
import {
  allow,
  constant,
  deny,
  defineFacet,
  until,
  untilAborted,
  type Ctx,
  type PiRoamPrincipal,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { admitOwner, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { ask } from "./plugin.ts";
import { Panel, Request, Tools, names, type Card } from "./contract.ts";
import { requirePrivate, type WatchScope } from "./private.ts";
import { items, valid, pending, telegram } from "./core.ts";
const switches = ask.thingValue(Tools, "switches", switchesValue(names));
async function verify(
  session: SessionId,
  main: string,
  ctx: Ctx<PiRoamPrincipal>,
  live?: WatchScope,
) {
  const access = await requirePrivate(session, ctx, live);
  if (ctx.principal?.kind === "person" && !access.ticks.includes("send"))
    throw Error("Send required");
  const agent = await ctx.get(AgentKind.contract, {
    workspace: session,
    thing: access.agentThing,
  });
  if ((await until(agent.main, (v) => v !== undefined, ctx)) !== main)
    throw Error("Main changed");
  if (live) {
    const watch = await agent.main.watch(ctx);
    live.stops.push(() => watch.stop());
    if (watch.value !== main) throw Error("Main changed");
    watch.start(async () => live.revoke());
    void watch.closed.then(live.revoke);
  }
  return (await ctx.get(Things, {})).owner({}, ctx);
}
export default defineFacet((host) => {
  serveToolSwitches(host, Tools, names, switches);
  const active = new Map<
    SessionId,
    { owner: string; q: ReturnType<typeof pending> }
  >();
  const watchers = new Set<(session: SessionId) => void>();
  const notify = (s: SessionId) => {
    for (const watch of watchers) watch(s);
  };
  host.serve(
    Panel,
    ({ session }, who, _, self) => {
      // admitOwner admits every Pi owner, not just the person who was asked.
      const current = () => {
        const entry = active.get(session);
        return who.kind === "person" && entry?.owner === who.person
          ? entry.q
          : undefined;
      };
      const card = self.writable<Card | null>(current()?.snapshot() ?? null);
      const checked = async (id: string, ctx: Ctx<PiRoamPrincipal>) => {
        const q = current();
        if (!q || !q.open() || q.card.id !== id || who.kind !== "person")
          return;
        if (
          (await verify(session, q.card.main, ctx)) !== who.person ||
          current() !== q
        )
          return;
        return q;
      };
      self.onLive(async (ctx) => {
        const update = (s: SessionId) => {
          if (s === session) card.set(current()?.snapshot() ?? null);
        };
        watchers.add(update);
        try {
          update(session);
          await untilAborted(ctx);
        } finally {
          watchers.delete(update);
        }
      });
      return {
        card: self.derive([card], ([value]) => value),
        pick: async ({ id, index }, ctx) => {
          const q = await checked(id, ctx);
          return q && !q.card.more ? q.finish(index) : false;
        },
        edit: async (change, ctx) => {
          const q = await checked(change.id, ctx);
          if (!q?.edit(change)) return false;
          notify(session);
          return true;
        },
      };
    },
    {
      admit: admitOwner,
      untraced: true,
      accepts: {
        1: { state: { card: (value) => (value?.more ? null : value) } },
      },
    },
  );
  host.serve(
    Request,
    (_, __, { session }) => ({
      choose: async ({ input, main, author, request }, ctx) => {
        const none = { status: "Unanswered. No permission granted." };
        if (!valid(input) || active.has(session)) return none;
        const q = pending(
          {
            ...input,
            main,
            id: crypto.randomUUID(),
            expires: Date.now() + 120000,
          },
          ctx.abortSignal,
        );
        const stops: WatchScope["stops"] = [];
        // Remember a revocation even if it races the final access check.
        let revoked = false;
        try {
          const owner = await verify(session, main, ctx, {
            revoke: () => {
              revoked = true;
              q.finish(-1);
            },
            stops,
          });
          const source = telegram(author, request, owner);
          // The v1 Telegram bridge is strictly single-choice. Never truncate a group.
          if (
            !owner ||
            (source ? !!input.more : author !== owner) ||
            active.has(session) ||
            !q.open()
          )
            return none;
          active.set(session, { owner, q });
          const bus = channel("forge.ask.telegram.v1");
          let offered = false;
          const offer = (data: unknown) => {
            const d = data as {
              session: string;
              person: string;
              main: string;
              bot: string;
              update: number;
              user: string;
              offers: unknown[];
            };
            if (
              source &&
              q.open() &&
              !offered &&
              d?.session === session &&
              d.person === owner &&
              d.main === main &&
              d.bot === source.bot &&
              d.update === source.update &&
              (!source.user || source.user === d.user) &&
              Array.isArray(d.offers)
            ) {
              offered = true;
              d.offers.push({ card: q.card, open: q.open, finish: q.finish });
            }
          };
          try {
            if (source) bus.subscribe(offer);
            notify(session);
            const index = await q.promise;
            if (
              index === -1 ||
              (await verify(session, main, ctx)) !== owner ||
              revoked
            )
              return none;
            const status =
              "Selected for clarification only. Not authorization.";
            if (Array.isArray(index)) {
              const list = items(input);
              return {
                status,
                answers: index.map((choice, i) => ({
                  item: i + 1,
                  choice: choice + 1,
                  label: list[i]!.choices[choice]!,
                })),
              };
            }
            return {
              status,
              choice: index + 1,
              label: input.choices[index]!,
            };
          } finally {
            if (source) bus.unsubscribe(offer);
            active.delete(session);
            notify(session);
          }
        } finally {
          q.finish(-1);
          await Promise.all(stops.map((stop) => stop()));
        }
      },
    }),
    {
      admit: (_, p) =>
        constant(
          p.kind === "worker"
            ? allow({ session: p.session })
            : deny("Worker only"),
        ),
      untraced: true,
      accepts: {
        1: {
          methods: {
            choose: {
              args: (old) => old,
              result: ({ answers, ...single }) => single,
            },
          },
        },
      },
    },
  );
});
