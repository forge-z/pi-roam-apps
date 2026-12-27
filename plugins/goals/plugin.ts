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
export const goals = plugin("forge.goals");

// Presence only: the native switch controls availability, not owner permissions.
export const labels = goals.messages({
  en: {
    access: "Goals access",
    unavailable:
      "Goals is disabled here and below. No further turns are approved. Saved reviews keep their usual expiry.",

    displayGroup: "Chat & project defaults",
    prefTurns: "Goals · proposed turns",
    prefMinutes: "Goals · proposed minutes",
    prefTokens: "Goals · proposed token limit",
    title: "Goals",
    open: "Open Goals",
  },
});
export const Availability = goals.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Goals access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

const prefTurnsValue = oneOf("1", "2", "3", "5", "10");
const prefTurnsSchema = obj({
  base: prefTurnsValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefTurnsValue }), {
    max: 256,
  }),
});
export const prefTurns = goals.preference<Static<typeof prefTurnsSchema>>(
  "display-turns",
  {
    version: 1,
    schema: prefTurnsSchema,
    default: { base: "3", overrides: [] },
  },
);
const prefMinutesValue = oneOf("5", "10", "15", "30", "60");
const prefMinutesSchema = obj({
  base: prefMinutesValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefMinutesValue }), {
    max: 256,
  }),
});
export const prefMinutes = goals.preference<Static<typeof prefMinutesSchema>>(
  "display-minutes",
  {
    version: 1,
    schema: prefMinutesSchema,
    default: { base: "10", overrides: [] },
  },
);
const prefTokensValue = oneOf("10000", "30000", "60000", "100000", "200000");
const prefTokensSchema = obj({
  base: prefTokensValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefTokensValue }), {
    max: 256,
  }),
});
export const prefTokens = goals.preference<Static<typeof prefTokensSchema>>(
  "display-tokens",
  {
    version: 1,
    schema: prefTokensSchema,
    default: { base: "60000", overrides: [] },
  },
);
