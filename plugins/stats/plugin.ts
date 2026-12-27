import {
  plugin,
  admin,
  viewer,
  type ThingListRow,
  WorkspaceId,
  arr,
  obj,
  oneOf,
} from "@earendil-works/pi-roam/v1";
export const stats = plugin("forge.stats");
export const labels = stats.messages({
  en: {
    access: "Stats access",
    unavailable: "Stats is disabled here and below. Stored data is unchanged.",
    displayGroup: "Chat & project defaults",
    prefPeriod: "Stats · starting period",
    prefDepth: "Stats · entry limit",
    title: "Stats",
    open: "Open Stats",
  },
});
export const Availability = stats.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Stats access", input: {} },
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
  return stats.preference(key, {
    version: 1,
    schema: obj({
      base: value,
      overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
    }),
    default: { base, overrides: [] },
  });
}
export const periodOptions = [
  "day",
  "hour",
  "week",
  "30d",
  "90d",
  "sample",
] as const;
export const prefPeriod = choice("display-period", periodOptions, "day");
export const depthOptions = ["250", "2500", "10000"] as const;
export const prefDepth = choice("display-depth", depthOptions, "250");
