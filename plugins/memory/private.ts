// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import {
  type Ctx,
  forbidden,
  NO_THING,
  type PiRoamPrincipal,
  type SessionId,
  type ThingId,
  ShareList,
  until,
} from "@earendil-works/pi-roam/v1";
import {
  callerKey,
  SessionAccess,
  Things,
} from "@earendil-works/pi-roam/v1/server";

const defined = (value: unknown) => value !== undefined;

/** Private inheritance alone isn't enough: check direct grants on the agent and book as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  book: ThingId,
) {
  const denied = () =>
    forbidden("Memory decisions require an owner-only session.");
  const principal = ctx.principal;
  if (
    !principal ||
    principal.kind === "server" ||
    (principal.kind === "worker" && principal.session !== session)
  )
    throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.kind === "person" && principal.person !== owner) throw denied();
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  const answer = await until(access.answer, defined, ctx);
  if (!answer?.ticks.includes("read")) throw denied();
  for (const thing of [NO_THING, answer.agentThing, book]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    const current = await until(share.list, defined, ctx);
    let hasOwner = false;
    for (const { party, owner: isOwner } of current.rows) {
      if (party.kind === "agent" && party.session === session) continue;
      if (party.kind !== "person" || party.person !== owner) throw denied();
      if (isOwner) hasOwner = true;
    }
    if (!hasOwner) throw denied();
  }
  ctx.abortSignal?.throwIfAborted();
  return { owner, agentThing: answer.agentThing };
}
