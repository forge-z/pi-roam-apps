// Owner/share checks adapted from Roland Kákonyi's pi-roam-browser (MIT; LICENSE.roland).
import { Availability, available } from "./plugin.ts";
import {
  ThingsList,
  Locate,
  NOT_ASKED,
  Pi,
  Workspace,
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

import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Project } from "@earendil-works/pi-roam/v1/coding";

/** Private inheritance alone isn't enough: check direct grants on both objects as well. */
export async function requirePrivate(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
  live?: { revoke: () => void; cleanup: (stop: () => void) => void },
) {
  const denied = () => forbidden("Proactive requires an owner-only session.");
  const principal = ctx.principal;
  if (
    !principal ||
    principal.kind === "server" ||
    (principal.kind === "worker" && principal.session !== session)
  )
    throw denied();
  const owner = await (await ctx.get(Things, {})).owner({}, ctx);
  if (principal.kind === "person" && principal.person !== owner) throw denied();
  const marker = await ctx.get(ThingsList, {
    workspace: session,
    kind: Availability.name,
    from: "",
  });
  const watch = await marker.list.watch(ctx);
  const visible = watch.value.rows.some(available);
  await watch.stop();
  if (!visible) throw denied();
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
  ctx.abortSignal?.throwIfAborted();
  return answer;
}

// Read as the person, never accepting a workspace id or a claimed parent from
// the page. Recheck the live path after opening its info refs and checking both
// Share lists. A move, an inert ancestor or a non-session fails closed.
export async function privatePath(
  session: SessionId,
  ctx: Ctx<PiRoamPrincipal>,
) {
  if (ctx.principal?.kind !== "person") throw forbidden("Owner required.");
  const location = await ctx.get(Locate, { workspace: session, ...NOT_ASKED });
  const found = await until(location.located, (v) => v !== undefined, ctx);
  const denied = () => forbidden("Private session path unavailable.");
  if (
    found?.kind !== "ready" ||
    found.placement !== "workspace" ||
    found.row.kind !== SessionWorkspace.name ||
    found.row.workspace !== session ||
    found.path[0]?.kind !== Pi.name ||
    found.path.some((p) => !p.present)
  )
    throw denied();
  const refs = await Promise.all(
    found.path.map(({ workspace }) => ctx.get(Workspace, { workspace })),
  );
  await requirePrivate(session, ctx);
  const path = found.path.map(({ workspace, kind }, i) => {
    const info = refs[i]!.info.value;
    if (
      !info?.present ||
      info.workspace !== workspace ||
      info.kind !== kind ||
      info.parent !== (found.path[i - 1]?.workspace ?? null)
    )
      throw denied();
    return {
      workspace,
      kind,
      inherit: info.showsThings,
      private: info.private,
      label:
        i === 0
          ? "Global"
          : workspace === session
            ? "This chat"
            : `${kind === Project.name ? "Project" : "Workspace"} · ${info.name}`,
    };
  });
  return path;
}
