import { givesTo } from "@earendil-works/pi-roam/v1/server";
import {
  allow,
  constant,
  deny,
  type Caller,
  type Ctx,
  forbidden,
  type PiRoamPrincipal,
  type Self,
  ThingsList,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Availability, visible } from "./contract.ts";

export const workersOnly = {
  admit: (_: unknown, p: PiRoamPrincipal) =>
    constant(
      p.kind === "worker"
        ? allow({ session: p.session })
        : deny("Workers only"),
    ),
  untraced: true,
} as const;

// A worker can open a thing at its origin as well as through its own session.
export function access(
  self: Self<PiRoamPrincipal>,
  workspace: WorkspaceId,
  caller: Caller,
) {
  // Plain state members cannot depend on a list. Follow the corresponding live grants.
  const grants = [givesTo(self, workspace, caller)];
  if (caller.kind === "agent" && caller.session !== workspace)
    grants.push(givesTo(self, caller.session, caller));
  return self.derive(grants, (places) =>
    places.every((answers) =>
      Object.values(answers).some(
        (r) => r.kind === Availability.name && r.ticks.includes("read"),
      ),
    ),
  );
}

export async function requireAccess(
  workspace: WorkspaceId,
  ctx: Ctx<PiRoamPrincipal>,
) {
  const list = await ctx.get(ThingsList, {
    workspace,
    kind: Availability.name,
    from: "",
  });
  const w = await list.list.watch(ctx);
  const allowed = w.value.rows.some(visible);
  await w.stop();
  if (!allowed) throw forbidden("Memory unavailable here");
  if (ctx.principal?.kind === "worker" && ctx.principal.session !== workspace)
    await requireAccess(ctx.principal.session, ctx);
}
