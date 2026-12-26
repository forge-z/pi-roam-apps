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
