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
import { goals } from "./plugin.ts";
const limits = {
  turns: int({ min: 1, max: 10 }),
  minutes: int({ min: 1, max: 60 }),
  tokens: int({ min: 1000, max: 500000 }),
};
const budget = obj(limits);
export type Budget = Static<typeof budget>;
const objective = obj({ criterion: str({ max: 240 }), due: str({ max: 24 }) });
export const evidence = obj({
  source: str({ max: 120 }),
  finding: str({ max: 240 }),
});
export type Objective = Static<typeof objective>;
export type Evidence = Static<typeof evidence>;
const command = obj({
  run: opt(str({ max: 36 })),
  action: oneOf("get", "start", "pause", "resume", "stop", "verify", "clear"),
  revision: opt(str({ max: 64 })),
  limits: opt(budget),
  objective: opt(objective),
  evidence: opt(evidence),
  notify: opt(bool()),
});
const state = obj({
  run: str(),
  revision: str(),
  goal: str(),
  steps: arr(str()),
  done: int(),
  status: str(),
  reason: str(),
  running: bool(),
  ready: bool(),
  telegram: bool(),
  notify: bool(),
  limits: budget,
  used: int(),
  spent: int(),
  strikes: int(),
  seconds: int(),
  review: opt(
    obj({
      goal: str(),
      criterion: str(),
      due: str(),
      outcome: str(),
      overdue: bool(),
      canVerify: bool(),
      evidence: opt(evidence),
      verifiedAt: opt(str()),
    }),
  ),
});
export type Command = Static<typeof command>;
export type State = Static<typeof state>;
export const Review = goals.remote("review", {
  version: 4,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, state) },
});
const signal = obj({
  event: oneOf("busy", "idle", "sent", "continue", "stop", "changed"),
  head: str(),
  tokens: int(),
});
export type Signal = Static<typeof signal>;
export const Gate = goals.remote("gate", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    check: method(
      obj({
        main: ConversationKey,
        tag: opt(str()),
        dispatch: opt(
          obj({ expected: str(), text: str(), id: str(), expires: int() }),
        ),
      }),
      signal,
    ),
  },
});
