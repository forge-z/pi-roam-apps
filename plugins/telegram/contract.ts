import {
  bool,
  opt,
  int,
  oneOf,
  type Static,
  obj,
  str,
  method,
  Session,
  SessionId,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { telegram } from "./plugin.ts";
const tag = str({ max: 150 });
const turn = { main: ConversationKey, tag };
const count = int({ min: 0, max: 200 });
const pulse = obj({
  matched: bool(),
  tools: count,
  errors: count,
  reads: count,
  changes: count,
  pr: int({ min: 0, max: 9999999 }),
  stage: oneOf("none", "pr", "tests", "review"),
  event: int({ min: 0 }),
  update: opt(obj({ event: int({ min: 1 }), text: str({ min: 1, max: 700 }) })),
});
export type Pulse = Static<typeof pulse>;
export const Lane = telegram.remote("scheduled-turn", {
  version: 5,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    interactive: method(
      obj(turn),
      obj({ kind: oneOf("wait", "skip", "reply"), text: str() }),
    ),
    progress: method(
      obj({
        ...turn,
        after: opt(int({ min: 0 })),
      }),
      pulse,
    ),
    launch: method(
      obj({
        main: ConversationKey,
        id: str({ max: 64 }),
        tag,
        text: str({ max: 4096 }),
        diagnostic: opt(bool()),
      }),
      obj({ lane: ConversationKey }),
    ),
  },
});

// One live server reference per opted-in input. A newly bound reference cannot
// reconstruct the observer or its receipts from session history after a reload.
export const Continuation = telegram.remote("continuation", {
  version: 3,
  params: { session: SessionId, nonce: str({ max: 40 }) },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    arm: method(obj({ ...turn, rounds: bool() }), bool()),
    extend: method(obj({ tag }), bool()),
    check: method(
      obj({}),
      obj({
        kind: oneOf("skip", "wait", "reply", "inline"),
        text: str({ max: 4000 }),
      }),
    ),
  },
});
