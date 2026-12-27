import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const health = plugin("forge.health");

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
