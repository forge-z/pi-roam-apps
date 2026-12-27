import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const usage = plugin("forge.usage");

const prefQuotasValue = oneOf("Show", "Hide");
const prefQuotasSchema = obj({
  base: prefQuotasValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefQuotasValue }), {
    max: 256,
  }),
});
export const prefQuotas = usage.preference<Static<typeof prefQuotasSchema>>(
  "display-quotas",
  {
    version: 1,
    schema: prefQuotasSchema,
    default: { base: "Show", overrides: [] },
  },
);
