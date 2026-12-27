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
export const health = plugin("forge.health");

// Presence only: the native switch controls availability, not owner permissions.
export const labels = health.messages({
  en: {
    access: "Health access",
    unavailable:
      "Health is disabled here and below. Monitoring stops. Start a new observation after enabling access.",

    displayGroup: "Chat & project defaults",
    prefRows: "Health · recent transitions",
    title: "Health",
    open: "Open Health",
  },
});
export const Availability = health.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Health access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

const prefRowsValue = oneOf("5", "10", "30");
const prefRowsSchema = obj({
  base: prefRowsValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefRowsValue }), {
    max: 256,
  }),
});
export const prefRows = health.preference<Static<typeof prefRowsSchema>>(
  "display-rows",
  {
    version: 1,
    schema: prefRowsSchema,
    default: { base: "30", overrides: [] },
  },
);
