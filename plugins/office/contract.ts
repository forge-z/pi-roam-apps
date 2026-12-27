import {
  lit,
  int,
  arr,
  obj,
  oneOf,
  opt,
  str,
  type Static,
  type ThingListRow,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { office } from "./plugin.ts";
export { office };
export const names = ["document"] as const;
export const Tools = office.thing("tools", toolSwitches(names, "Office"));
// Disable here hides the inherited thing. Individual switches only affect agent tools.
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

export const args = obj({
  action: oneOf("status", "inspect", "create", "edit"),
  format: oneOf("xlsx", "docx", "pptx"),
  revision: opt(str({ max: 64 })),
  file: opt(str({ min: 1, max: 240 })),
  view: opt(oneOf("text", "outline", "visual")),
  page: opt(int({ min: 1, max: 200 })),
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
const image = obj({
  type: lit("image"),
  mimeType: lit("image/png"),
  data: str({ max: 4000000 }),
});
export const result = obj({
  revision: opt(str({ max: 64 })),
  status: str(),
  content: opt(str()),
  image: opt(image),
  pages: opt(int()),
  path: opt(str()),
  warning: opt(str()),
});
import {
  bool,
  bytes,
  method,
  Server,
  SessionId,
} from "@earendil-works/pi-roam/v1";
export const panelInput = obj({
  action: oneOf(
    "list",
    "upload",
    "open",
    "take",
    "release",
    "save",
    "download",
    "field",
    "visual",
  ),
  page: opt(int({ min: 1, max: 200 })),
  revision: opt(str({ max: 64 })),
  file: opt(str({ max: 240 })),
  target: opt(str({ max: 80 })),
  upload: opt(bytes({ max: 8388608 })),
  request: opt(args),
});
export const panelState = obj({
  status: str(),
  revision: str(),
  taken: bool(),
  active: str(),
  files: opt(arr(str())),
  content: opt(str()),
  image: opt(image),
  pages: opt(int()),
  warning: opt(str()),
  download: opt(bytes({ max: 8388608 })),
  field: opt(str()),
});
export type PanelState = Static<typeof panelState>;
export type PanelInput = Static<typeof panelInput>;
export const Desk = office.remote("desk", {
  version: 2,
  hostAddress: () => Server(),
  params: { session: SessionId },
  admission: obj({}),
  state: {},
  methods: {
    panel: method(panelInput, panelState),
    document: method(obj({ request: args, root: str({ max: 4096 }) }), result),
  },
});
