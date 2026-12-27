// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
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

import { Tools, available } from "./contract.ts";

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  live?: { revoke: () => void; cleanup: (stop: () => void) => void },
) {
  const denied = () => forbidden("Office requires an owner-only session.");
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
    if (live) {
      const watch = await share.list.watch(ctx);
      live.cleanup(() => {
        void watch.stop();
      });
      if (JSON.stringify(current) !== JSON.stringify(watch.value))
        throw denied();
      watch.start(async () => live.revoke());
      void watch.closed.then((end) => {
        if (end.kind !== "stopped") live.revoke();
      });
    }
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
  const tools = await ctx.get(ThingsList, {
    workspace: session,
    kind: Tools.name,
    from: "",
  });
  const watch = await tools.list.watch(ctx);
  const enabled = watch.value.rows.some(available);
  await watch.stop();
  if (!enabled) throw forbidden("Office is disabled here.");
  ctx.abortSignal?.throwIfAborted();
  return answer;
}
