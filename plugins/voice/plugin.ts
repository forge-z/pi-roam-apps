import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const voice = plugin("forge.voice");

const prefMicValue = oneOf("Show", "Hide");
const prefMicSchema = obj({
  base: prefMicValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefMicValue }), {
    max: 256,
  }),
});
export const prefMic = voice.preference<Static<typeof prefMicSchema>>(
  "display-mic",
  {
    version: 1,
    schema: prefMicSchema,
    default: { base: "Show", overrides: [] },
  },
);
