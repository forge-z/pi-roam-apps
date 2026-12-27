import { givesTo } from "@earendil-works/pi-roam/v1/server";
import {
  type Caller,
  type Ctx,
  forbidden,
  type PiRoamPrincipal,
  type Self,
  ThingsList,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Availability, visible } from "./contract.ts";

function params(workspace: WorkspaceId) {
  return { workspace, kind: Availability.name, from: "" } as const;
}

// A worker can open a thing at its origin as well as through its own session.
export function access(
  self: Self<PiRoamPrincipal>,
  workspace: WorkspaceId,
  caller: Caller,
) {
  // Plain state members cannot depend on a list. Follow the corresponding live grants.
  function granted(at: WorkspaceId) {
    return self.derive([givesTo(self, at, caller)], ([answers]) =>
      Object.values(answers).some(
        (r) => r.kind === Availability.name && r.ticks.includes("read"),
      ),
    );
  }
  const at = granted(workspace);
  return caller.kind === "agent" && caller.session !== workspace
    ? self.derive(
        [at, granted(caller.session)],
        ([there, here]) => there && here,
      )
    : at;
}

export async function requireAccess(
  workspace: WorkspaceId,
  ctx: Ctx<PiRoamPrincipal>,
) {
  const list = await ctx.get(ThingsList, params(workspace));
  const w = await list.list.watch(ctx);
  const allowed = w.value.rows.some(visible);
  await w.stop();
  if (!allowed) throw forbidden("Memory unavailable here");
  if (ctx.principal?.kind === "worker" && ctx.principal.session !== workspace)
    await requireAccess(ctx.principal.session, ctx);
}
