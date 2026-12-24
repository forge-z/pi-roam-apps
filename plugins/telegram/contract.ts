import {
  obj,
  str,
  method,
  Session,
  SessionId,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { telegram } from "./plugin.ts";
export const Lane = telegram.remote("scheduled-turn", {
  version: 1,
  params: { session: SessionId },
  hostAddress: ({ session }) => Session({ session }),
  admission: obj({}),
  methods: {
    launch: method(
      obj({
        main: ConversationKey,
        id: str({ max: 64 }),
        tag: str({ max: 150 }),
        text: str({ max: 4096 }),
      }),
      obj({ lane: ConversationKey }),
    ),
  },
});
