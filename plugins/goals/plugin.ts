import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const goals = plugin("forge.goals");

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
