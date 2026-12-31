import {
  SessionId,
  type Static,
  arr,
  bool,
  oneOf,
  Server,
  method,
  obj,
  str,
  int,
  opt,
} from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { scheduler } from "./plugin.ts";
export const names = ["reminders"] as const;
export const Tools = scheduler.thing("tools", toolSwitches(names, "Scheduler"));
export const args = obj({
  action: str({ max: 12 }),
  language: opt(str({ max: 10 })),
  runs: opt(int({ min: 1, max: 930 })),
  id: opt(int({ min: 1 })),
  text: opt(str({ min: 1, max: 1000 })),
  when: opt(str({ max: 40 })),
  zone: opt(str({ max: 50 })),
});
export const result = obj({ status: str() });
export const Agenda = scheduler.remote("agenda-api", {
  version: 5,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
  state: {},
  methods: { manage: method(args, result) },
});

// The browser never receives a pairing, a ticket, schedule text or an open-ended status.
export const kinds = [
  "reminder",
  "main",
  "isolated",
  "watch",
  "diagnostic",
  "legacy",
] as const;
const entry = obj({
  at: int({ min: 0, max: 8640000000000000 }),
  kind: oneOf(...kinds),
  dispatched: bool(),
  status: oneOf(
    "unknown",
    "sent",
    "failed",
    "claimed",
    "skipped",
    "answered",
    "silent",
    "changed",
    "unconfirmed",
    "uncertain",
    "paused",
    "expired",
    "clear",
  ),
});
export type Entry = Static<typeof entry>;
export const History = scheduler.remote("history", {
  version: 1,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  methods: {
    recent: method(
      obj({}),
      obj({ available: bool(), events: arr(entry, { max: 50 }) }),
    ),
  },
});
