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
  ThingsList,
} from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { admitOwner, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { ask } from "./plugin.ts";
import {
  available,
  Panel,
  Request,
  Tools,
  names,
  type Card,
} from "./contract.ts";
import { requirePrivate } from "./private.ts";
import { valid, pending, telegram } from "./core.ts";
const switches = ask.thingValue(Tools, "switches", switchesValue(names));
async function verify(
  session: SessionId,
  main: string,
  ctx: Ctx<PiRoamPrincipal>,
) {
  const access = await requirePrivate(session, ctx);
  if (ctx.principal?.kind === "person" && !access.ticks.includes("send"))
    throw Error("Send required");
  const agent = await ctx.get(AgentKind.contract, {
    workspace: session,
    thing: access.agentThing,
  });
  if ((await until(agent.main, (v) => v !== undefined, ctx)) !== main)
    throw Error("Main changed");
  return (await ctx.get(Things, {})).owner({}, ctx);
}
export default defineFacet((host) => {
  serveToolSwitches(host, Tools, names, switches);
  const active = new Map<SessionId, ReturnType<typeof pending>>();
  const watchers = new Set<(session: SessionId) => void>();
  const notify = (s: SessionId) => {
    for (const watch of watchers) watch(s);
  };
  host.serve(
    Panel,
    ({ session }, who, _, self) => {
      const card = self.writable<Card | null>(
        active.get(session)?.card ?? null,
      );
      self.onLive(async (ctx) => {
        const update = (s: SessionId) => {
          if (s === session) card.set(active.get(s)?.card ?? null);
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
          const q = active.get(session);
          if (!q || q.card.id !== id || who.kind !== "person") return false;
          if ((await verify(session, q.card.main, ctx)) !== who.person)
            return false;
          return q.finish(index);
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    Request,
    (_, __, { session }) => ({
      choose: async ({ input, main, author, request }, ctx) => {
        const none = { status: "Unanswered. No permission granted." };
        if (!valid(input)) return none;
        const owner = await verify(session, main, ctx);
        const source = telegram(author, request, owner);
        if (!owner || (!source && author !== owner) || active.has(session))
          return none;
        // A live question can also be waiting on Telegram, with no panel open.
        const tools = await ctx.get(ThingsList, {
          workspace: session,
          kind: Tools.name,
          from: "",
        });
        const watch = await tools.list.watch(ctx);
        if (!watch.value.rows.some(available) || active.has(session)) {
          await watch.stop();
          return none;
        }
        const q = pending(
          {
            ...input,
            main,
            id: crypto.randomUUID(),
            expires: Date.now() + 120000,
          },
          ctx.abortSignal,
        );
        active.set(session, q);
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
        if (source) bus.subscribe(offer);
        try {
          watch.start(async (call) => {
            if (call.kind === "failed" || !call.value.rows.some(available))
              q.finish(-1);
          });
          void watch.closed.then(() => q.finish(-1));
          notify(session);
          const index = await q.promise;
          if (index < 0 || (await verify(session, main, ctx)) !== owner)
            return none;
          return {
            status: "Selected for clarification only. Not authorization.",
            choice: index + 1,
            label: input.choices[index]!,
          };
        } finally {
          if (source) bus.unsubscribe(offer);
          active.delete(session);
          notify(session);
          await watch.stop();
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
    },
  );
});
