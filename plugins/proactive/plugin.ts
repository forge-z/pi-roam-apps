import {
  admin,
  viewer,
  type ThingListRow,
  plugin,
  obj,
} from "@earendil-works/pi-roam/v1";
export const proactive = plugin("forge.proactive");

// Presence only: the native switch controls availability, not owner permissions.
export const labels = proactive.messages({
  en: {
    access: "Proactive access",
    unavailable:
      "Proactive is disabled here and below. Checks and alerts stop. Saved follow-ups are not deleted.",
    title: "Proactive",
    open: "Open Proactive",
  },
});
export const Availability = proactive.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Proactive access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}
