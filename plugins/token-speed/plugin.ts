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
export const tokenSpeedPlugin = plugin("forge.token-speed");
export const appearance = tokenSpeedPlugin.messages({
  en: {
    access: "Token Speed access",
    unavailable: "Token Speed is disabled here and below.",
    displayGroup: "Chat & project defaults",
    prefSpeed: "Token Speed · composer",
  },
});
export const Availability = tokenSpeedPlugin.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Token Speed access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: appearance.message("access"), gives: [] },
  },
});
export const visible = (row: ThingListRow) =>
  row.available && row.letIn && !row.hidden && !row.blocked;

export const speedOptions = ["Show", "Hide"] as const;
const value = oneOf(...speedOptions);
export const prefSpeed = tokenSpeedPlugin.preference("display-speed", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Show", overrides: [] },
});
