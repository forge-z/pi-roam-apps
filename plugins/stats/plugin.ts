import {
  plugin,
  admin,
  viewer,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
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

const prefPeriodValue = oneOf("day", "hour", "week", "30d", "90d", "sample");
const prefPeriodSchema = obj({
  base: prefPeriodValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefPeriodValue }), {
    max: 256,
  }),
});
export const prefPeriod = stats.preference<Static<typeof prefPeriodSchema>>(
  "display-period",
  {
    version: 1,
    schema: prefPeriodSchema,
    default: { base: "day", overrides: [] },
  },
);
const prefDepthValue = oneOf("250", "2500", "10000");
const prefDepthSchema = obj({
  base: prefDepthValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefDepthValue }), {
    max: 256,
  }),
});
export const prefDepth = stats.preference<Static<typeof prefDepthSchema>>(
  "display-depth",
  {
    version: 1,
    schema: prefDepthSchema,
    default: { base: "250", overrides: [] },
  },
);
