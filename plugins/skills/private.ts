// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import { Availability } from "./plugin.ts";
import {
  ThingsList,
  type Ctx,
  forbidden,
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
) {
  const denied = () => forbidden("Skills requires an owner-only session.");
  const principal = ctx.principal;
  if (principal?.kind !== "person") throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.person !== owner) throw denied();
  const accessList = await ctx.get(ThingsList, {
    workspace: session,
    kind: Availability.name,
    from: "",
  });
  const w = await accessList.list.watch(ctx);
  const rows = w.value.rows;
  await w.stop();
  if (!rows.some((r) => r.available && r.letIn && !r.hidden && !r.blocked))
    throw denied();
  const access = await ctx.get(SessionAccess, {
    session,
    callerKey: callerKey(principal),
  });
  const answer = await until(
    access.answer,
    (value) => value !== undefined,
    ctx,
  );
  if (!answer?.ticks.includes("read")) throw denied();
  for (const thing of [NO_THING, answer.agentThing]) {
    const share = await ctx.get(ShareList, { workspace: session, thing });
    const current = await until(
      share.list,
      (value) => value !== undefined,
      ctx,
    );
    const { rows } = current;
    if (
      !rows.some(
        (row) =>
          row.owner &&
          row.party.kind === "person" &&
          row.party.person === owner,
      )
    )
      throw denied();
    for (const { party } of rows) {
      if (party.kind === "person" && party.person === owner) continue;
      if (party.kind === "agent" && party.session === session) continue;
      throw denied();
    }
  }
  ctx.abortSignal?.throwIfAborted();
  return owner;
}
