import {
  plugin,
  admin,
  viewer,
  WorkspaceId,
  arr,
  obj,
  oneOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
export const skills = plugin("forge.skills");
// A presence marker only. Disable here hides it without touching any plugin data.
export const labels = skills.messages({
  en: {
    displayGroup: "Chat & project defaults",
    prefSort: "Skills · draft order",
    access: "Skills access",
    unavailable:
      "Skills is disabled here and below. This does not delete drafts.",
    title: "Skills",
    open: "Open Skills",
  },
});
export const Availability = skills.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Skills access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});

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
