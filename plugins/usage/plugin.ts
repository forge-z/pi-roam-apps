import {
  admin,
  viewer,
  type ThingListRow,
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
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

export const quotasOptions = ["Show", "Hide"] as const;
const value = oneOf(...quotasOptions);
export const prefQuotas = usage.preference("display-quotas", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Show", overrides: [] },
});
