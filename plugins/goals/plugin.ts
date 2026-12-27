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
export const goals = plugin("forge.goals");

// Presence only: the native switch controls availability, not owner permissions.
export const labels = goals.messages({
  en: {
    access: "Goals access",
    unavailable:
      "Goals is disabled here and below. No further turns are approved. Saved reviews keep their usual expiry.",

    displayGroup: "Chat & project defaults",
    prefTurns: "Goals · proposed turns",
    prefMinutes: "Goals · proposed minutes",
    prefTokens: "Goals · proposed token limit",
    title: "Goals",
    open: "Open Goals",
  },
});
export const Availability = goals.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Goals access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

function choice<T extends string>(
  key: string,
  options: readonly T[],
  base: NoInfer<T>,
) {
  const value = oneOf(...options);
  return goals.preference(key, {
    version: 1,
    schema: obj({
      base: value,
      overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
    }),
    default: { base, overrides: [] },
  });
}
export const turnsOptions = ["1", "2", "3", "5", "10"] as const;
export const prefTurns = choice("display-turns", turnsOptions, "3");
export const minutesOptions = ["5", "10", "15", "30", "60"] as const;
export const prefMinutes = choice("display-minutes", minutesOptions, "10");
export const tokensOptions = [
  "10000",
  "30000",
  "60000",
  "100000",
  "200000",
] as const;
export const prefTokens = choice("display-tokens", tokensOptions, "60000");
