import {
  plugin,
  WorkspaceId,
  arr,
  obj,
  oneOf,
} from "@earendil-works/pi-roam/v1";
export const tasks = plugin("forge.tasks");

export const progressOptions = ["Show", "Hide"] as const;
const value = oneOf(...progressOptions);
export const prefProgress = tasks.preference("display-progress", {
  version: 1,
  schema: obj({
    base: value,
    overrides: arr(obj({ workspace: WorkspaceId, value }), { max: 256 }),
  }),
  default: { base: "Show", overrides: [] },
});
