import {
  int,
  method,
  obj,
  oneOf,
  opt,
  Server,
  Session,
  SessionId,
  PersonId,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import {
  ConversationKey,
  ModelChoice,
} from "@earendil-works/pi-roam/v1/harness";
import { fallback } from "./plugin.ts";
const command = obj({
  action: oneOf("get", "resume"),
  revision: opt(str({ max: 64 })),
});
const fields = {
  status: oneOf("unavailable", "switch", "ready", "started"),
  source: str(),
  revision: str(),
};
const signal = obj(fields);
export type Signal = Static<typeof signal>;
const state = obj({ ...fields, target: str() });
export type State = Static<typeof state>;
export type Command = Static<typeof command>;
export const Review = fallback.remote("review", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, state) },
});
export const Gate = fallback.remote("gate", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    check: method(
      obj({
        main: ConversationKey,
        owner: PersonId,
        choice: ModelChoice,
        expected: opt(str()),
        expires: opt(int()),
      }),
      signal,
    ),
  },
});
