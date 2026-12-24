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
const command = obj({
  run: opt(str({ max: 36 })),
  action: oneOf("get", "start", "pause", "resume", "stop"),
  revision: opt(str({ max: 64 })),
  limits: opt(budget),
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
});
export type Command = Static<typeof command>;
export type State = Static<typeof state>;
export const Review = goals.remote("review", {
  version: 2,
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
