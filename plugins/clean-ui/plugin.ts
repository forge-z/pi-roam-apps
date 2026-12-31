import {
  admin,
  arr,
  obj,
  oneOf,
  plugin,
  viewer,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";

export const cleanUIPlugin = plugin("forge.clean-ui");
export const labels = cleanUIPlugin.messages({
  en: {
    access: "Clean UI access",
    unavailable: "Pi Clean UI is disabled here and below.",
    group: "Chat & project defaults",
    look: "Pi Clean UI · appearance",
  },
});
export const Availability = cleanUIPlugin.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Clean UI access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});

export const looks = ["Clean", "Native"] as const;
const value = oneOf(...looks);
export const prefLook = cleanUIPlugin.preference("display-look", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Clean", overrides: [] },
});
