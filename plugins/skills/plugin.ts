import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const skills = plugin("forge.skills");

const prefSortValue = oneOf("Recent", "Name");
const prefSortSchema = obj({
  base: prefSortValue,
  overrides: arr(obj({ workspace: WorkspaceId, value: prefSortValue }), {
    max: 256,
  }),
});
export const prefSort = skills.preference<Static<typeof prefSortSchema>>(
  "display-sort",
  {
    version: 1,
    schema: prefSortSchema,
    default: { base: "Recent", overrides: [] },
  },
);
