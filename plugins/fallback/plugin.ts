import {
  plugin,
  admin,
  viewer,
  obj,
  ThingsList,
  type ThingListRow,
  type Ctx,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
export const fallback = plugin("forge.fallback");
export const labels = fallback.messages({
  en: {
    access: "Fallback access",
    unavailable:
      "Fallback is disabled here and below. Saved pairs and approvals are kept. Choose a regular model to continue.",
    title: "Fallback",
    open: "Open Fallback",
  },
  "pt-BR": {
    title: "Fallback",
    open: "Abrir Fallback",
    access: "Acesso ao Fallback",
    unavailable:
      "O Fallback está desativado aqui e abaixo. Pares e aprovações são mantidos. Escolha um modelo comum para continuar.",
  },
});
// A presence marker only. Hiding it never changes the plugin's saved data.
export const Availability = fallback.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Fallback access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export const visible = (r: ThingListRow) =>
  r.available && r.letIn && !r.hidden && !r.blocked;
export async function available(workspace: WorkspaceId, ctx: Ctx) {
  const list = await ctx.get(ThingsList, {
    workspace,
    kind: Availability.name,
    from: "",
  });
  const watch = await list.list.watch(ctx);
  const rows = watch.value.rows;
  await watch.stop();
  return rows.some(visible);
}
