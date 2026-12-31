import {
  Server,
  SessionId,
  method,
  obj,
  str,
  int,
  oneOf,
  opt,
  bool,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { memory } from "./plugin.ts";
import { workerRemote } from "./contract.ts";
import { textLimit } from "./core.ts";

export const validPin = (pin: string) => /^\d{4,16}:\d{1,16}$/.test(pin);
export const manage = obj({
  action: oneOf(
    "get",
    "enable",
    "disable",
    "pause",
    "resume",
    "clear",
    "erase",
  ),
  expected: opt(str({ max: 64 })),
});
export const status = obj({
  enabled: bool(),
  paired: bool(),
  matches: bool(),
  paused: bool(),
  revision: str(),
  suffix: str(),
  count: int(),
});
export type Status = Static<typeof status>;
export type Choice = Static<typeof manage>["action"];
export const BotControls = memory.remote("bot-controls", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { change: method(manage, status) },
});
export const access = obj({
  main: str({ max: 100 }),
  person: str({ max: 64 }),
  at: int(),
  peer: str({ max: 48 }),
  pause: opt(bool()),
  expected: opt(str({ max: 64 })),
  note: opt(
    obj({ key: str({ max: 64 }), text: str({ max: textLimit }), entry: int() }),
  ),
});
export const result = obj({
  pin: str(),
  since: int(),
  data: str(),
  revision: str(),
  message: str(),
});
export const BotAccess = memory.remote("bot-access", {
  ...workerRemote,
  methods: { use: method(access, result) },
});
