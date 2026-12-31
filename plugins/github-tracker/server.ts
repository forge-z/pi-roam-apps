import {
  contribute,
  type Ctx,
  defineFacet,
  forbidden,
  NO_THING,
  type PiRoamPrincipal,
  type SessionId,
  ShareList,
  ThingsList,
  type NativeWatchable,
} from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  callerKey,
  PersonsRemoved,
  SessionAccess,
  Things,
  thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { repository, Tracker } from "./contract.ts";
import { readPublic } from "./github.ts";
import { Availability, available, ownerOnly, tracker } from "./plugin.ts";
import { serveStore, Store } from "./store.ts";

// Admission alone does not cover a chat shared or a project disabled since opening the panel.
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
) {
  const deny = () =>
    forbidden("GitHub Tracker requires an enabled, owner-only chat.");
  const who = ctx.principal;
  if (who?.kind !== "person") throw deny();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (who.person !== owner) throw deny();
  // These watches live only until the RPC ends. Do not reuse a last good value
  // after the reference closes or access is lost and then restored mid-request.
  let revoked = false;
  const checks: (() => boolean)[] = [];
  async function follow<T>(
    source: NativeWatchable<T>,
    valid: (v: T) => boolean,
  ) {
    const watch = await source.watch(ctx);
    if (!valid(watch.value)) throw deny();
    checks.push(() => valid(source.value));
    watch.start(async (change) => {
      if (change.kind !== "value" || !valid(change.value)) revoked = true;
    });
    void watch.closed.then(() => {
      revoked = true;
    });
    return watch.value;
  }
  const marker = await ctx.get(ThingsList, {
    workspace: session,
    kind: Availability.name,
    from: "",
  });
  await follow(marker.state, (v) => v.kind === "live");
  await follow(marker.list, (v) => v.rows.some(available));
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(who),
  });
  await follow(access.state, (v) => v.kind === "live");
  const agent = access.answer.value?.agentThing;
  const answer = await follow(
    access.answer,
    (v) => !!v?.ticks.includes("read") && v.agentThing === agent,
  );
  if (!answer) throw deny();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    await follow(share.state, (v) => v.kind === "live");
    await follow(share.list, (v) => !!v && ownerOnly(v, owner, session));
  }
  const recheck = () => {
    ctx.abortSignal?.throwIfAborted();
    if (revoked || checks.some((check) => !check())) throw deny();
  };
  recheck();
  return { owner, recheck };
}

export default defineFacet((host) => {
  thingServer(host, Availability, { implement: () => ({}) });
  serveStore(host);
  contribute(host, tracker.id("cleanup"), (self) => {
    const store = self.get(Store, {});
    self.contribute(SessionRemoved, async (session, ctx) => {
      await store.forgetSession({ session }, ctx);
    });
    self.contribute(PersonsRemoved, async (persons, ctx) => {
      for (const owner of persons) await store.forgetOwner({ owner }, ctx);
    });
  });
  let fetching = false;
  host.serve(
    Tracker,
    ({ session }, _principal, _admitted, self) => {
      const store = self.get(Store, {});
      return {
        run: async (input, ctx) => {
          const { owner, recheck } = await requirePrivate(session, ctx);
          const key = { owner, session };
          const saved = await store.apply({ ...key, input }, ctx);
          if (input.action === "add" && !saved.message) {
            // A final removal may have committed while the add was waiting for storage.
            const things = await ctx.get(Things, {});
            const found = await things.archivedOf(
              { workspaces: [session] },
              ctx,
            );
            if (!found.length) await store.forgetSession({ session }, ctx);
          }
          recheck();
          const name = repository(input.name);
          if (
            input.action !== "refresh" ||
            !name ||
            !saved.names.includes(name)
          )
            return saved;
          if (fetching)
            return {
              ...saved,
              message: "Another refresh is in progress. Try again shortly.",
            };
          fetching = true;
          try {
            const result = await readPublic(name, ctx.abortSignal);
            const current = await store.apply({ ...key, input }, ctx);
            recheck();
            if (!current.names.includes(name)) return current;
            return typeof result === "string"
              ? { ...current, message: result }
              : { ...current, report: result };
          } finally {
            fetching = false;
          }
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
});
