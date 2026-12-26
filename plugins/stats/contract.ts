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
const period = oneOf("hour", "day", "week", "sample");
export type Period = Static<typeof period>;
const timing = obj({ samples: int(), median: opt(num()), p90: opt(num()) });
const row = obj({ name: str(), count: int(), errors: int(), time: timing });
const amount = obj({ count: int(), value: num() });
const snapshot = obj({
  at: int(),
  period,
  scanned: int(),
  more: bool(),
  excluded: int(),
  requests: int(),
  errors: int(),
  aborted: int(),
  limited: int(),
  deferred: int(),
  time: timing,
  models: arr(row),
  tools: arr(row),
  results: int(),
  toolErrors: int(),
  pluginInputs: int(),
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
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { read: method(obj({ period }), snapshot) },
});
export const Gate = stats.remote("gate", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: { read: method(obj({ period, main: ConversationKey }), snapshot) },
});
