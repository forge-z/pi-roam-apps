import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import {
  type Ctx,
  type NativeWatchable,
  defineFacet,
  method,
  obj,
  PersonId,
  type PiRoamPrincipal,
  SessionId,
  ThingId,
  withAbortSignal,
  BACKGROUND_CONTEXT,
} from "@earendil-works/pi-roam/v1";
import {
  thingServer,
  admitOwner,
  ServerRuntime,
} from "@earendil-works/pi-roam/v1/server";
import {
  action,
  Continuous,
  Gate,
  Resources,
  Review,
  snapshot,
} from "./contract.ts";
import { Availability, health, prefRows } from "./plugin.ts";
import { requirePrivate } from "./private.ts";
import { readResources } from "./resources.ts";
import { type Cursor, watches } from "./watch.ts";

// Both modes use exactly the same server-only worker projection and checks.
async function sample(
  runtime: ServerRuntime,
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  before?: Cursor,
) {
  const { agentThing } = await requirePrivate(session, ctx);
  if (before && before.agent !== agentThing) throw Error("Session changed");
  const page = await runtime.host.root(
    async (root) =>
      (await root.get(Gate, { session })).scan(
        before ? { after: before.head } : {},
        root,
      ),
    ctx,
  );
  const fresh = await requirePrivate(session, ctx);
  if (fresh.agentThing !== agentThing || (before && before.main !== page.main))
    throw Error("Session changed");
  const { main, head, ...batch } = page;
  return { cursor: { main, head, agent: agentThing }, batch };
}

function createService(runtime: NativeWatchable<ServerRuntime>) {
  return watches(async ({ session, owner, agent }, signal, revoke, poll) => {
    // No page context, sign-in or name retained. Recheck as the consenting
    // person, never as the server. Only the worker gate uses server authority.
    const by = {
      principal: { kind: "person" as const, person: owner, name: "" },
    };
    const context = withAbortSignal(signal, BACKGROUND_CONTEXT);
    await runtime.value.host.root(
      async (guard) => {
        if ((await requirePrivate(session, guard, revoke)).agentThing !== agent)
          return;
        await poll((before) =>
          runtime.value.host.root(
            (ctx) => sample(runtime.value, session, ctx, before),
            context,
            by,
          ),
        );
      },
      context,
      by,
    );
  });
}

// Empty params: one host-lifetime local object, independent of web holds.
const Store = health.local("watches", {
  version: 1,
  params: {},
  members: {
    control: method(
      obj({ session: SessionId, owner: PersonId, agent: ThingId, action }),
      snapshot,
    ),
  },
});

export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefRows]);
  host.serve(
    Resources,
    ({ session }) => ({
      read: async (_, ctx) => {
        const { agentThing } = await requirePrivate(session, ctx);
        const result = await readResources(ctx.abortSignal);
        if ((await requirePrivate(session, ctx)).agentThing !== agentThing)
          throw Error("Session changed");
        return result;
      },
    }),
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    Store,
    (_, self) => {
      const runtime = self.registry(ServerRuntime);
      const service = self.open(
        async () => createService(runtime),
        (service) => service.close(),
      );
      return {
        control: ({ action, ...target }, ctx) =>
          service.value.control(target, action, ctx.abortSignal),
      };
    },
    { untraced: true },
  );
  host.serve(
    Continuous,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const store = self.get(Store, {});
      return {
        control: async ({ action }, ctx) => {
          const { agentThing } = await requirePrivate(
            session,
            ctx,
            undefined,
            action === "stop",
          );
          const result = await store.control(
            { session, owner: principal.person, agent: agentThing, action },
            ctx,
          );
          if (
            result.data &&
            (await requirePrivate(session, ctx)).agentThing !== agentThing
          )
            throw Error("Session changed");
          return result;
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    Review,
    ({ session }, principal, _, self) => {
      if (principal.kind !== "person") throw Error("Owner only");
      const runtime = self.registry(ServerRuntime);
      let cursor: Cursor | undefined;
      let busy = false;
      return {
        sample: async ({ begin }, ctx) => {
          if (busy || (!begin && !cursor))
            throw Error("Start a new observation");
          busy = true;
          const before = begin ? undefined : cursor;
          cursor = undefined;
          try {
            const result = await sample(runtime.value, session, ctx, before);
            cursor = result.cursor;
            return result.batch;
          } finally {
            busy = false;
          }
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
