import {
  admin,
  viewer,
  type ThingListRow,
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const voice = plugin("forge.voice");

// Presence only: the native switch controls availability, not owner permissions.
export const labels = voice.messages({
  en: {
    access: "Voice access",
    unavailable:
      "Voice is disabled here and below. Voice turns stop. Your provider keys stay connected.",

    displayGroup: "Chat & project defaults",
    prefMic: "Voice · microphone beside Send",
    title: "Voice",
    open: "Open Voice",
  },
});
export const Availability = voice.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Voice access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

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
