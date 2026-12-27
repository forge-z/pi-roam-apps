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
const pulse = obj({
  matched: bool(),
  tools: int({ min: 0, max: 200 }),
  errors: int({ min: 0, max: 200 }),
  reads: int({ min: 0, max: 200 }),
  changes: int({ min: 0, max: 200 }),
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
      obj({ main: ConversationKey, tag: str({ max: 150 }) }),
      obj({ kind: oneOf("wait", "skip", "reply"), text: str() }),
    ),
    progress: method(
      obj({
        main: ConversationKey,
        tag: str({ max: 150 }),
        after: opt(int({ min: 0 })),
      }),
      pulse,
    ),
    launch: method(
      obj({
        main: ConversationKey,
        id: str({ max: 64 }),
        tag: str({ max: 150 }),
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
  version: 2,
  params: { session: SessionId, nonce: str({ max: 40 }) },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    arm: method(
      obj({ main: ConversationKey, tag: str({ max: 150 }), rounds: bool() }),
      bool(),
    ),
    extend: method(obj({ tag: str({ max: 150 }) }), bool()),
    check: method(
      obj({}),
      obj({ kind: oneOf("skip", "wait", "reply"), text: str({ max: 4000 }) }),
    ),
  },
});
