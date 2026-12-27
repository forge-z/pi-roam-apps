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

const denied = () => forbidden("Health requires an owner-only session.");

/** A continuous watch also follows the references between checks. Its root's
 * cancellation releases all watches. Never rely on a dead reference's last value. */
async function check<T>(
  source: NativeWatchable<T>,
  valid: (v: T) => boolean,
  ctx: Ctx<PiRoamPrincipal>,
  revoke?: () => void,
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

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  revoke?: () => void,
  stopOnly = false,
) {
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
    await check(marker.list, (v) => v.rows.some(available), ctx, revoke);
  }
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  await check(access.state, (v) => v.kind === "live", ctx, revoke);
  const expected = access.answer.value?.agentThing;
  const answer = await check(
    access.answer,
    (v) => !!v?.ticks.includes("read") && v.agentThing === expected,
    ctx,
    revoke,
  );
  if (!answer) throw denied();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    await check(share.state, (v) => v.kind === "live", ctx, revoke);
    await check(
      share.list,
      (value) => {
        if (!value || value.moreAfter) return false;
        const { rows } = value;
        return (
          rows.some(
            ({ party, owner: flag }) =>
              flag && party.kind === "person" && party.person === owner,
          ) &&
          rows.every(
            ({ party }) =>
              (party.kind === "person" && party.person === owner) ||
              (party.kind === "agent" && party.session === session),
          )
        );
      },
      ctx,
      revoke,
    );
  }
  ctx.abortSignal?.throwIfAborted();
  return answer;
}
