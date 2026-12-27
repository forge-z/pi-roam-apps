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
export const skills = plugin("forge.skills");
// A presence marker only. Disable here hides it without touching any plugin data.
export const labels = skills.messages({
  en: {
    displayGroup: "Chat & project defaults",
    prefSort: "Skills · draft order",
    access: "Skills access",
    unavailable:
      "Skills is disabled here and below. This does not delete drafts.",
    title: "Skills",
    open: "Open Skills",
  },
});
export const Availability = skills.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Skills access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

export const sortOptions = ["Recent", "Name"] as const;
const value = oneOf(...sortOptions);
export const prefSort = skills.preference("display-sort", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Recent", overrides: [] },
});
