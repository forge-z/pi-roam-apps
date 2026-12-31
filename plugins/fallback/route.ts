import {
  int,
  arr,
  opt,
  oneOf,
  editor,
  obj,
  method,
  Server,
  SessionId,
  PersonId,
  str,
  Session,
  bool,
  type Static,
} from "@earendil-works/pi-roam/v1";
import {
  ProviderId,
  ModelProvider,
  ModelId,
} from "@earendil-works/pi-roam/v1/providers";
import {
  ConversationKey,
  ThinkingLevel,
} from "@earendil-works/pi-roam/v1/harness";
import { fallback } from "./plugin.ts";
export const Router = fallback.thing("router", {
  implements: ModelProvider,
  version: 1,
  make: { atLeast: editor, for: "people" },
  ticks: {},
  input: obj({}),
});
export const ref = obj({ provider: ProviderId, model: ModelId });
export type Ref = Static<typeof ref>;
export const sameModel = (a: Ref, b: Ref) =>
  a.provider === b.provider && a.model === b.model;
export const plan = obj({
  thinking: ThinkingLevel,
  since: int({ min: 0 }),
  main: ConversationKey,
  owner: PersonId,
  primary: ref,
  reserve: ref,
  enabled: bool(),
  revision: str(),
});
export type Plan = Static<typeof plan>;
export const Access = fallback.remote("route-access", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  methods: { resolve: method(obj({ provider: ProviderId }), plan) },
});
export const Pins = fallback.remote("pins", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    prepare: method(
      obj({ main: ConversationKey, primary: ref, reserve: ref }),
      obj({ a: ConversationKey, b: ConversationKey }),
    ),
  },
});
export const auto = "forge-auto";
const status = obj({
  configured: bool(),
  choices: arr(obj({ label: str(), ref })),
  primary: str(),
  reserve: str(),
  enabled: bool(),
  revision: str(),
  selected: bool(),
});
const action = obj({
  op: oneOf("get", "prepare", "disable", "enable"),
  expected: opt(str()),
  reserve: opt(ref),
});
export type Status = Static<typeof status>;
export type Action = Static<typeof action>;
export const Setup = fallback.remote("setup", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(action, status) },
});
