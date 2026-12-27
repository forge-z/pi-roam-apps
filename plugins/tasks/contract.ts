import {
  arr,
  editor,
  int,
  method,
  obj,
  oneOf,
  opt,
  str,
  type Static,
  viewer,
} from "@earendil-works/pi-roam/v1";
import { tasks } from "./plugin.ts";
export const view = tasks.view("checklist");
export const labels = tasks.messages({
  en: {
    displayGroup: "Chat & project defaults",
    prefProgress: "Tasks · progress card",
    name: "Tasks",
    view: "Checklist",
    read: "View task",
    write: "Update task",
  },
  "pt-BR": {
    displayGroup: "Chat & project defaults",
    prefProgress: "Tasks · progress card",
    name: "Tarefas",
    view: "Etapas",
    read: "Ver tarefa",
    write: "Atualizar tarefa",
  },
});
const line = str({ min: 1, max: 180 }),
  steps = arr(line, { min: 1, max: 20 }),
  note = str({ max: 300 });
export const input = obj({
  action: oneOf(
    "get",
    "start",
    "advance",
    "block",
    "pause",
    "resume",
    "cancel",
  ),
  revision: opt(int({ min: 0 })),
  goal: opt(line),
  steps: opt(steps),
  note: opt(note),
});
export const state = obj({
  revision: int({ min: 0 }),
  status: oneOf(
    "empty",
    "active",
    "paused",
    "blocked",
    "completed",
    "cancelled",
  ),
  goal: str({ max: 180 }),
  steps: arr(line, { max: 20 }),
  done: int({ min: 0, max: 20 }),
  note,
});
export type Plan = Static<typeof state>;
export type Change = Static<typeof input>;
export const empty: Plan = {
  revision: 0,
  status: "empty",
  goal: "",
  steps: [],
  done: 0,
  note: "",
};
export const result = obj({ message: str(), plan: state });
export const Board = tasks.thing("board", {
  version: 1,
  make: { atLeast: editor },
  input: obj({}),
  state: { plan: state },
  methods: { change: method(input, result) },
  ticks: {
    read: { label: labels.message("read"), atLeast: viewer, gives: ["plan"] },
    write: {
      label: labels.message("write"),
      atLeast: editor,
      gives: ["read", "change"],
    },
  },
});
