import {
  admin,
  obj,
  plugin,
  viewer,
  type ThingListRow,
} from "@earendil-works/pi-roam/v1";

export const images = plugin("forge.images");
export const labels = images.messages({
  en: {
    title: "Images",
    open: "Open Images",
    access: "Images access",
    disabled:
      "Images is disabled here and below. Downloaded copies are unchanged.",
  },
});

export const Availability = images.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Images access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});

export function available(row: ThingListRow) {
  return (
    row.available &&
    row.letIn &&
    !row.hidden &&
    !row.blocked &&
    row.ticks.includes("read")
  );
}
