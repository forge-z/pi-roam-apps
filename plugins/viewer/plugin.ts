import {
  admin,
  obj,
  plugin,
  viewer as readOnly,
  type ThingListRow,
} from "@earendil-works/pi-roam/v1";

export const viewer = plugin("forge.viewer");
export const labels = viewer.messages({
  en: {
    access: "Viewer access",
    unavailable: "Viewer is disabled here and below.",
    title: "Viewer",
    open: "Open Viewer",
  },
});

// Only this availability marker is shared. No file or model state goes to Pi.
export const Availability = viewer.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Viewer access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: readOnly, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}
