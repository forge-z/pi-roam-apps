import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const tasks = plugin("forge.tasks");

const prefProgressValue = oneOf("Show", "Hide");
const prefProgressSchema = obj({
  base: prefProgressValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefProgressValue }), {
    max: 256,
  }),
});
export const prefProgress = tasks.preference<Static<typeof prefProgressSchema>>(
  "display-progress",
  {
    version: 1,
    schema: prefProgressSchema,
    default: { base: "Show", overrides: [] },
  },
);
