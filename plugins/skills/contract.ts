import {
  arr,
  int,
  method,
  obj,
  oneOf,
  opt,
  Server,
  SessionId,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { skills } from "./plugin.ts";
const draft = obj({
  name: str({ max: 64 }),
  description: str({ max: 400 }),
  triggers: str({ max: 500 }),
  body: str({ max: 6000 }),
});
const version = obj({
  revision: int(),
  at: int(),
  restoredFrom: opt(int()),
  draft,
});
const command = obj({
  action: oneOf("list", "open", "create", "save", "restore", "delete"),
  id: opt(str({ max: 36 })),
  revision: opt(int({ min: 1 })),
  target: opt(int({ min: 1 })),
  draft: opt(draft),
});
const state = obj({
  message: str(),
  items: arr(obj({ id: str(), head: version })),
  selected: opt(str()),
  history: arr(version),
});
export type Draft = Static<typeof draft>;
export type Version = Static<typeof version>;
export type State = Static<typeof state>;
export type Command = Static<typeof command>;
export const Library = skills.remote("library", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, state) },
});
