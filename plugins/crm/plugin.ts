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
export const crm = plugin("forge.crm");
export const labels = crm.messages({
  en: {
    access: "CRM access",
    unavailable: "CRM is disabled here and below. Stored data is unchanged.",
    displayGroup: "Chat & project defaults",
    prefFirst: "CRM · opening tab",
    title: "CRM",
    open: "Open CRM",
  },
});
export const Availability = crm.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "CRM access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

export const firstOptions = [
  "Pipeline",
  "Follow-ups",
  "Companies",
  "Contacts",
] as const;
const value = oneOf(...firstOptions);
export const prefFirst = crm.preference("display-first", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Pipeline", overrides: [] },
});
