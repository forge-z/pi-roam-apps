// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import { Availability, available } from "./plugin.ts";
import {
  ThingsList,
  type Ctx,
  forbidden,
  type NativeWatchable,
  NO_THING,
  type PiRoamPrincipal,
  type SessionId,
  ShareList,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  callerKey,
  SessionAccess,
  Things,
} from "@earendil-works/pi-roam/v1/server";

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  revoke?: () => void,
  stopOnly = false,
) {
  const denied = () => forbidden("Health requires an owner-only session.");

  /** A continuous watch also follows the references between checks. Its root's
   * cancellation releases all watches. Never rely on a dead reference's last value. */
  async function check<T>(
    source: NativeWatchable<T>,
    valid: (v: T) => boolean,
  ) {
    if (!revoke) {
      const value = await until(source, (v) => v !== undefined, ctx);
      if (!valid(value)) throw denied();
      return value;
    }
    const watch = await source.watch(ctx);
    if (!valid(watch.value)) throw denied();
    watch.start(async (call) => {
      if (call.kind !== "value" || !valid(call.value)) revoke();
    });
    void watch.closed.then(revoke);
    return watch.value;
  }

  const principal = ctx.principal;
  if (principal?.kind !== "person") throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.person !== owner) throw denied();
  if (!stopOnly) {
    const marker = await ctx.get(ThingsList, {
      workspace: session,
      kind: Availability.name,
      from: "",
    });
    await check(marker.list, (v) => v.rows.some(available));
  }
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  await check(access.state, (v) => v.kind === "live");
  const expected = access.answer.value?.agentThing;
  const answer = await check(
    access.answer,
    (v) => !!v?.ticks.includes("read") && v.agentThing === expected,
  );
  if (!answer) throw denied();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    await check(share.state, (v) => v.kind === "live");
    await check(share.list, (value) => {
      if (!value || value.moreAfter) return false;
      let hasOwner = false;
      for (const { party, owner: isOwner } of value.rows) {
        if (party.kind === "agent" && party.session === session) continue;
        if (party.kind !== "person" || party.person !== owner) return false;
        if (isOwner) hasOwner = true;
      }
      return hasOwner;
    });
  }
  ctx.abortSignal?.throwIfAborted();
  return answer;
}
