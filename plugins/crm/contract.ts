import {
  arr,
  int,
  method,
  obj,
  oneOf,
  opt,
  Server,
  SessionId,
  str,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { crm } from "./plugin.ts";
export const stages = ["Lead", "Qualified", "Proposal", "Won", "Lost"] as const;
const id = str({ max: 36 });
const fields = {
  kind: oneOf("Company", "Contact", "Deal"),
  name: str({ max: 120 }),
  company: id,
  contact: id,
  email: str({ max: 160 }),
  phone: str({ max: 40 }),
  stage: oneOf(...stages),
  amount: str({ max: 14 }),
  due: str({ max: 10 }),
  next: str({ max: 180 }),
};
const draft = obj(fields);
export type Draft = Static<typeof draft>;
const record = obj({
  ...fields,
  id,
  history: arr(obj({ at: str(), text: str() })),
});
export type Entry = Static<typeof record>;
export const board = obj({ revision: int(), entries: arr(record) });
export type Board = Static<typeof board>;
export const command = obj({
  action: oneOf("get", "save", "delete", "import"),
  revision: opt(int({ min: 0 })),
  id: opt(id),
  draft: opt(draft),
  note: opt(str({ max: 600 })),
  csv: opt(str({ max: 65536 })),
});
export type Command = Static<typeof command>;
export const result = obj({ board, message: str() });
export type Result = Static<typeof result>;
export const Review = crm.remote("review", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, result) },
});
