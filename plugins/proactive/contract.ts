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
export const settingsActions = Object.freeze([
  "place",
  "chat",
  "universal",
  "override",
] as const);
export const goalOutcomes = Object.freeze([
  "Pending",
  "Unknown",
  "Unverified",
  "Verified",
] as const);
const topic = oneOf("deadline", "reply");
const source = oneOf("returns", "tasks", "goals");
const mode = oneOf("default", "on", "off");
const level = obj({
  label: str(),
  mode,
  action: oneOf(...settingsActions),
  index: int(),
});
const settings = obj({
  version: str(),
  rows: arr(obj({ source, levels: arr(level), origin: str(), on: bool() })),
});
export type Level = Static<typeof level>;
export type Source = Static<typeof source>;
export type Mode = Static<typeof mode>;
export type Settings = Static<typeof settings>;
const command = obj({
  action: oneOf(
    "get",
    ...settingsActions,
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
  source: opt(source),
  index: opt(int({ min: 0 })),
  mode: opt(mode),
  expected: opt(str({ max: 64 })),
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
  settings: opt(settings),
  suspended: opt(bool()),
  enabled: bool(),
  paused: bool(),
  alerts: bool(),
  returns: bool(),
  returnSource: str(),
  tasks: bool(),
  goals: bool(),
  objective: opt(
    obj({
      outcome: oneOf(...goalOutcomes, "None"),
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
  version: 7,
  params: { session: SessionId },
  hostAddress: () => Server(),
  admission: obj({}),
  state: {},
  methods: { change: method(command, state) },
});
