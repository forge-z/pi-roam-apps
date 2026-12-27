import {
  admin,
  viewer,
  type ThingListRow,
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const usage = plugin("forge.usage");
export const appearance = usage.messages({
  en: {
    access: "Usage access",
    unavailable: "Usage is disabled here and below.",
    displayGroup: "Chat & project defaults",
    prefQuotas: "Usage · web cost details",
  },
});
export const Availability = usage.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Usage access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: appearance.message("access"), gives: [] },
  },
});
export const visible = (row: ThingListRow) =>
  row.available && row.letIn && !row.hidden && !row.blocked;

const prefQuotasValue = oneOf("Show", "Hide");
const prefQuotasSchema = obj({
  base: prefQuotasValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefQuotasValue }), {
    max: 256,
  }),
});
export const prefQuotas = usage.preference<Static<typeof prefQuotasSchema>>(
  "display-quotas",
  {
    version: 1,
    schema: prefQuotasSchema,
    default: { base: "Show", overrides: [] },
  },
);
