import {
  admin,
  arr,
  bool,
  int,
  method,
  obj,
  oneOf,
  plugin,
  Server,
  SessionId,
  type Static,
  type ThingListRow,
  viewer,
} from "@earendil-works/pi-roam/v1";
export const botInbox = plugin("forge.inbox");
export const labels = botInbox.messages({
  en: {
    title: "Bot Inbox · requires Executor Bot Inbox via MCP",
    history: "Bot Inbox History",
    open: "Open Bot Inbox History",
    hidden:
      "Bot Inbox is disabled here and below. Existing approvals keep their original expiry.",
  },
});
export const Availability = botInbox.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Bot Inbox access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("title"), gives: [] },
  },
});
export function enabled(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}

const batch = obj({
  at: int({ min: 0, max: 8640000000000000 }),
  kind: oneOf("alert", "summary", "reply"),
  status: oneOf(
    "dispatched",
    "accepted",
    "started",
    "completed",
    "unconfirmed",
  ),
});
const snapshot = obj({ linked: bool(), rows: arr(batch, { max: 100 }) });
export type Batch = Static<typeof batch>;
export type Snapshot = Static<typeof snapshot>;
export const History = botInbox.remote("history", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { read: method(obj({}), snapshot) },
});
