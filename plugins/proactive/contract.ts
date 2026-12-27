import {
  arr,
  bool,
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
import { proactive } from "./plugin.ts";
const topic = oneOf("deadline", "reply");
const command = obj({
  action: oneOf(
    "get",
    "enable",
    "clear",
    "pause",
    "resume",
    "goalsOn",
    "goalsOff",
    "returnsOn",
    "returnsOff",
    "tasksOn",
    "tasksOff",
    "alertsOn",
    "alertsOff",
    "add",
    "done",
    "dismiss",
    "snooze",
    "cancelExtra",
  ),
  revision: opt(int({ min: 0 })),
  id: opt(str({ max: 128 })),
  title: opt(str({ min: 1, max: 120 })),
  topic: opt(topic),
  lead: opt(oneOf("0", "4", "24", "48")),
  overdueAlert: opt(bool()),
  delay: opt(oneOf("tomorrow", "4h")),
  due: opt(str({ max: 24 })),
});
const state = obj({
  revision: int(),
  enabled: bool(),
  paused: bool(),
  alerts: bool(),
  returns: bool(),
  returnSource: str(),
  tasks: bool(),
  goals: bool(),
  objective: opt(
    obj({
      outcome: oneOf("Pending", "Unknown", "Unverified", "Verified", "None"),
      due: str(),
      overdue: bool(),
    }),
  ),
  source: str(),
  message: str(),
  items: arr(
    obj({
      id: str(),
      title: str(),
      kind: str(),
      due: str(),
      ready: bool(),
      overdue: bool(),
      review: str(),
      overdueAlert: bool(),
      snoozed: bool(),
    }),
  ),
});
export type Command = Static<typeof command>;
export type State = Static<typeof state>;
export const Review = proactive.remote("review", {
  version: 4,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, state) },
});
