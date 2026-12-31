import {
  arr,
  bool,
  int,
  method,
  num,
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
import { stats } from "./plugin.ts";
const period = oneOf("hour", "day", "week", "30d", "90d", "sample");
export const limits = [250, 2500, 10000] as const;
const limit = oneOf(...limits);
export type Limit = Static<typeof limit>;
export type Period = Static<typeof period>;
const timing = obj({ samples: int(), median: opt(num()), p90: opt(num()) });
const row = { name: str(), count: int(), errors: int(), time: timing };
const amount = obj({ count: int(), value: num() });
const cache = obj({
  samples: int(),
  prompt: num(),
  read: num(),
  write: num(),
  pairs: int(),
  drops: int(),
  reprocessed: num(),
  exposure: amount,
});
const snapshot = obj({
  at: int(),
  period,
  scanned: int(),
  pages: int(),
  inherited: bool(),
  earliest: opt(num()),
  latest: opt(num()),
  more: bool(),
  excluded: int(),
  requests: int(),
  errors: int(),
  aborted: int(),
  limited: int(),
  deferred: int(),
  time: timing,
  models: arr(
    obj({ ...row, total: amount, provider: amount, estimated: amount, cache }),
  ),
  tools: arr(obj(row)),
  results: int(),
  toolErrors: int(),
  pluginInputs: int(),
  cache,
  total: amount,
  input: amount,
  output: amount,
  read: amount,
  write: amount,
  reasoning: amount,
  image: amount,
  longWrite: amount,
  provider: amount,
  estimated: amount,
});
export type Snapshot = Static<typeof snapshot>;
export const Review = stats.remote("review", {
  version: 3,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { read: method(obj({ period, limit: opt(limit) }), snapshot) },
});
export const Gate = stats.remote("gate", {
  version: 3,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    read: method(obj({ period, limit, main: ConversationKey }), snapshot),
  },
});
