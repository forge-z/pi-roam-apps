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

const prefSpeedValue = oneOf("Show", "Hide");
const prefSpeedSchema = obj({
  base: prefSpeedValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefSpeedValue }), {
    max: 256,
  }),
});
export const prefSpeed = tokenSpeedPlugin.preference<
  Static<typeof prefSpeedSchema>
>("display-speed", {
  version: 1,
  schema: prefSpeedSchema,
  default: { base: "Show", overrides: [] },
});
