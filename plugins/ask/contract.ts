import {
  union,
  nul,
  SessionId,
  Server,
  method,
  obj,
  str,
  int,
  arr,
  oneOf,
  opt,
  bool,
  type Static,
  type ThingListRow,
} from "@earendil-works/pi-roam/v1";
import {
  toolSwitches,
  ConversationKey,
} from "@earendil-works/pi-roam/v1/harness";
import { ask } from "./plugin.ts";
export const names = ["choose"] as const;
export const Tools = ask.thing("tools", toolSwitches(names, "Ask"));
// Disable here hides the inherited thing. Individual switches only affect agent tools.
export function available(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

const fields = {
  question: str({ min: 1, max: 300 }),
  choices: arr(str({ min: 1, max: 48 }), { min: 2, max: 5 }),
  language: oneOf("pt-BR", "en"),
};
export const args = obj(fields);
export type Question = Static<typeof args>;
const card = obj({
  ...fields,
  id: str(),
  main: ConversationKey,
  expires: int(),
});
export type Card = Static<typeof card>;
export const result = obj({
  status: str(),
  choice: opt(int()),
  label: opt(str()),
});
export const Request = ask.remote("request", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: {},
  methods: {
    choose: method(
      obj({
        input: args,
        main: ConversationKey,
        author: str(),
        request: str(),
      }),
      result,
    ),
  },
});
export const Panel = ask.remote("panel", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: { card: union([card, nul()]) },
  methods: { pick: method(obj({ id: str(), index: int() }), bool()) },
});
