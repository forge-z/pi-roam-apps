import {
  arr,
  obj,
  oneOf,
  opt,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { office } from "./plugin.ts";
export { office };
export const names = ["document"] as const;
export const Tools = office.thing("tools", toolSwitches(names, "Office"));
export const args = obj({
  action: oneOf("status", "inspect", "create", "edit"),
  format: oneOf("xlsx", "docx", "pptx"),
  file: opt(str({ min: 1, max: 240 })),
  view: opt(oneOf("text", "outline")),
  changes: opt(
    arr(
      obj({
        target: opt(str({ min: 1, max: 80 })),
        value: str({ min: 1, max: 500 }),
      }),
      { min: 1, max: 30 },
    ),
  ),
});
export type Request = Static<typeof args>;
export const result = obj({
  status: str(),
  content: opt(str()),
  path: opt(str()),
  warning: opt(str()),
});
