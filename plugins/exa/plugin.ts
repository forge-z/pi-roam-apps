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
export const exa = plugin("forge.exa");
export const labels = exa.messages({
  en: {
    access: "Exa access",
    unavailable:
      "Exa is disabled here and below. Keys and panels are kept. Remote jobs are not stopped.",
    name: "Exa",
    view: "Research",
    use: "Use the connected Exa account",
    configure: "Connect an Exa account",
  },
  "pt-BR": {
    access: "Acesso à Exa",
    unavailable:
      "A Exa está desativada aqui e abaixo. Os painéis e as chaves são mantidos. Os trabalhos remotos continuam.",
    name: "Exa",
    view: "Pesquisa",
    use: "Usar a conta Exa",
    configure: "Conectar uma conta Exa",
  },
});
// A presence marker only. Hiding it never changes the plugin's saved data.
export const Availability = exa.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Exa access", input: {} },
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
