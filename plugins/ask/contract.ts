import {
  union,
  evolve,
  lit,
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

const item = {
  question: str({ min: 1, max: 300 }),
  choices: arr(str({ min: 1, max: 48 }), { min: 2, max: 5 }),
};
const fields = { ...item, language: oneOf("pt-BR", "en") };
const extra = { more: opt(arr(obj(item), { min: 1, max: 4 })) };
export const args = obj({ ...fields, ...extra });
export type Question = Static<typeof args>;
const card = {
  ...fields,
  id: str(),
  main: ConversationKey,
  expires: int(),
};
const progress = obj({
  revision: int(),
  rows: arr(obj({ index: int(), submitted: bool() }), { min: 2, max: 5 }),
});
const view = obj({ ...card, ...extra, progress: opt(progress) });
export type Card = Static<typeof view>;
const edit = { id: str(), revision: int() };
// Zero-based indices on the panel, like pick. Only tool results are one-based.
const change = union([
  obj({ ...edit, action: lit("save"), item: int(), index: int() }),
  obj({
    ...edit,
    action: lit("submit"),
    items: arr(int(), { min: 1, max: 5 }),
  }),
  obj({ ...edit, action: lit("skip") }),
]);
export type Change = Static<typeof change>;
const single = {
  status: str(),
  choice: opt(int()),
  label: opt(str()),
};
export const result = obj({
  ...single,
  answers: opt(
    arr(obj({ item: int(), choice: int(), label: str() }), { min: 2, max: 5 }),
  ),
});
const origin = { main: ConversationKey, author: str(), request: str() };
const RequestV1 = ask.remote("request", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: {},
  methods: {
    choose: method(obj({ input: obj(fields), ...origin }), obj(single)),
  },
});
export const Request = evolve(RequestV1, (e) =>
  e.method("choose", obj({ input: args, ...origin }), result),
);
export const PanelV1 = ask.remote("panel", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: { card: union([obj(card), nul()]) },
  methods: { pick: method(obj({ id: str(), index: int() }), bool()) },
});
export const Panel = evolve(PanelV1, (e) =>
  e.state("card", union([view, nul()])).addMethod("edit", change, bool()),
);
