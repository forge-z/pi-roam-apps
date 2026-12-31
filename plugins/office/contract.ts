import {
  lit,
  int,
  arr,
  bool,
  bytes,
  method,
  obj,
  oneOf,
  opt,
  Server,
  SessionId,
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

const revision = opt(str({ max: 64 }));
const page = opt(int({ min: 1, max: 200 }));
export const args = obj({
  action: oneOf("status", "inspect", "create", "edit"),
  format: oneOf("xlsx", "docx", "pptx"),
  revision,
  file: opt(str({ min: 1, max: 240 })),
  view: opt(oneOf("text", "outline", "visual")),
  page,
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
const preview = {
  content: opt(str()),
  image: opt(image),
  pages: opt(int()),
};
export const result = obj({
  revision,
  status: str(),
  ...preview,
  path: opt(str()),
  warning: opt(str()),
});
export type Report = Omit<Static<typeof result>, "revision" | "path">;
const sheet = int({ min: 1, max: 1500 });
const cellText = str({ max: 1024 });
const grid = obj({
  sheets: arr(str({ max: 128 }), { max: 1500 }),
  sheet,
  limited: bool(),
  cells: arr(
    obj({
      row: int({ min: 1, max: 1048576 }),
      column: str({ min: 1, max: 3 }),
      value: cellText,
      formula: opt(cellText),
      comment: opt(cellText),
    }),
    { max: 5000 },
  ),
});
export type Grid = Static<typeof grid>;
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
    "grid",
  ),
  sheet: opt(sheet),
  page,
  revision,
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
  ...preview,
  warning: opt(str()),
  download: opt(bytes({ max: 8388608 })),
  field: opt(str()),
  grid: opt(grid),
});
export type PanelState = Static<typeof panelState>;
export type PanelInput = Static<typeof panelInput>;
export const Desk = office.remote("desk", {
  version: 3,
  hostAddress: () => Server(),
  params: { session: SessionId },
  admission: obj({}),
  state: {},
  methods: {
    panel: method(panelInput, panelState),
    document: method(obj({ request: args, root: str({ max: 4096 }) }), result),
  },
});
