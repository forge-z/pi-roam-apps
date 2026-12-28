import {
  admin,
  viewer,
  type ThingListRow,
  type PersonId,
  type SessionId,
  type ShareRow,
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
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

// A shared rule, not a shared grant: the server reads both lists independently.
export function privateList(
  rows: readonly ShareRow[],
  session: SessionId,
  owner: PersonId,
) {
  let hasOwner = false;
  for (const { party, owner: isOwner } of rows) {
    if (party.kind === "agent" && party.session === session) continue;
    if (party.kind !== "person" || party.person !== owner) return false;
    if (isOwner) hasOwner = true;
  }
  return hasOwner;
}

export const micOptions = ["Show", "Hide"] as const;
const value = oneOf(...micOptions);
export const prefMic = voice.preference("display-mic", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Show", overrides: [] },
});
