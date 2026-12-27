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

const prefFirstValue = oneOf("Pipeline", "Follow-ups", "Companies", "Contacts");
const prefFirstSchema = obj({
  base: prefFirstValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefFirstValue }), {
    max: 256,
  }),
});
export const prefFirst = crm.preference<Static<typeof prefFirstSchema>>(
  "display-first",
  {
    version: 1,
    schema: prefFirstSchema,
    default: { base: "Pipeline", overrides: [] },
  },
);
