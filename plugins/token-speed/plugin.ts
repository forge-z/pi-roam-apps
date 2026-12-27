import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const tokenSpeedPlugin = plugin("forge.token-speed");

const prefSpeedValue = oneOf("Show", "Hide");
const prefSpeedSchema = obj({
  base: prefSpeedValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefSpeedValue }), {
    max: 256,
  }),
});
export const prefSpeed = tokenSpeedPlugin.preference<
  Static<typeof prefSpeedSchema>
>("display-speed", {
  version: 1,
  schema: prefSpeedSchema,
  default: { base: "Show", overrides: [] },
});
