import {
  arr,
  bool,
  int,
  method,
  obj,
  oneOf,
  opt,
  Server,
  Session,
  SessionId,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { health } from "./plugin.ts";

export const sources = ["read", "write", "edit", "bash", "codemode"] as const;
const observation = obj({
  source: oneOf(...sources),
  at: int(),
  failed: bool(),
});
export type Observation = Static<typeof observation>;
const sample = {
  events: arr(observation),
  gap: bool(),
  skipped: int(),
  now: int(),
};
const batch = obj(sample);
export type Batch = Static<typeof batch>;

// One manual server snapshot, independent of both tool-observation modes.
const percent = opt(int({ min: 0, max: 100 }));
const reading = obj({ at: int(), cpu: percent, ram: percent, disk: percent });
export type Reading = Static<typeof reading>;
export const Resources = health.remote("resources", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { read: method(obj({}), reading) },
});

// Each panel has its own short-lived cursor. No arbitrary history queries.
export const Review = health.remote("review", {
  version: 1,
  params: { session: SessionId, panel: str({ min: 1, max: 64 }) },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { sample: method(obj({ begin: bool() }), batch) },
});
export const Gate = health.remote("gate", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    scan: method(
      obj({ after: opt(int({ min: 0 })) }),
      obj({ ...sample, head: int(), main: ConversationKey }),
    ),
  },
});

// A separate owner action: neither mounting a panel nor sampling grants consent.
const signal = opt(
  obj({
    at: int(),
    state: oneOf("success", "error", "incident", "recovered"),
  }),
);
export const historyLimit = 30;
const monitor = obj({
  signals: obj({
    read: signal,
    write: signal,
    edit: signal,
    bash: signal,
    codemode: signal,
  }),
  history: arr(
    obj({
      source: oneOf(...sources),
      at: int(),
      state: oneOf("incident", "recovered"),
    }),
    { max: historyLimit },
  ),
  observed: int(),
  skipped: int(),
  gaps: int(),
  now: int(),
});
export type Monitor = Static<typeof monitor>;
export const action = oneOf("status", "start", "stop");
export type Action = Static<typeof action>;
export const snapshot = obj({
  state: oneOf("off", "starting", "running", "full"),
  now: int(),
  data: opt(monitor),
});
export type Snapshot = Static<typeof snapshot>;
export const Continuous = health.remote("continuous", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: { control: method(obj({ action }), snapshot) },
});
