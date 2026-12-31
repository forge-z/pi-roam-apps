import {
  admin,
  type ThingListRow,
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
    access: "Tasks access",
    unavailable: "Tasks is disabled here and below. Stored content is kept.",
    displayGroup: "Chat & project defaults",
    prefProgress: "Tasks · progress card",
    name: "Tasks",
    view: "Checklist",
    read: "View task",
    write: "Update task",
  },
  "pt-BR": {
    access: "Acesso a Tasks",
    unavailable:
      "Tasks está desativado aqui e abaixo. As listas foram preservadas.",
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
// A presence marker only: no content, settings or extra permissions.
export const Availability = tasks.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Tasks access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function visible(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}
const BoardV1 = tasks.thing("board", {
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

// A card is identified by its position *at this revision*, even with duplicate
// step names. Moves are not part of the agent tool's input.
export const lanes = ["todo", "doing", "done"] as const;
export type Lane = (typeof lanes)[number];
const moveInput = obj({
  revision: int({ min: 0 }),
  index: int({ min: 0, max: 19 }),
  to: oneOf(...lanes),
});
export type Move = Static<typeof moveInput>;
export const Board = BoardV1.evolve((e) =>
  e
    .addMethod("move", moveInput, result)
    .changeTick("write", { gives: ["read", "change", "move"] }),
);
