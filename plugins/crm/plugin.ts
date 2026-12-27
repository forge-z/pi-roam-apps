import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const crm = plugin("forge.crm");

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
