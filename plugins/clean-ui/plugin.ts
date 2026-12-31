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
    accent: "Pi Clean UI · accent",
    contrast: "Pi Clean UI · contrast",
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

function choice<T extends string>(
  key: string,
  options: readonly T[],
  base: NoInfer<T>,
) {
  const value = oneOf(...options);
  return cleanUIPlugin.preference(key, {
    version: 1,
    schema: obj({
      base: value,
      overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
    }),
    default: { base, overrides: [] },
  });
}
export const looks = ["Clean", "Native"] as const;
export const accents = ["Classic", "Blue", "Teal", "Rose"] as const;
export const contrasts = ["Standard", "High"] as const;
export const prefLook = choice("display-look", looks, "Clean");
export const prefAccent = choice("display-accent", accents, "Classic");
export const prefContrast = choice("display-contrast", contrasts, "Standard");
