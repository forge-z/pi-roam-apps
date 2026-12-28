import {
  admin,
  type ThingListRow,
  Server,
  SessionId,
  int,
  editor,
  oneOf,
  viewer,
  str,
  obj,
  method,
  type IdOf,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { textLimit } from "./core.ts";
import { transferLimit } from "./transfer.ts";
import { memory } from "./plugin.ts";
export const workerRemote = {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
} as const;
export const Reports = memory.remote("recent-reports", {
  ...workerRemote,
  methods: {
    context: method(
      obj({
        main: str({ max: 100 }),
        turn: str({ max: 64 }),
        at: int(),
        since: int(),
        person: str({ max: 64 }),
        pin: str({ max: 48 }),
      }),
      str(),
    ),
  },
});
export const BookView = memory.view("notes");
export const labels = memory.messages({
  en: {
    access: "Memory access",
    unavailable: "Memory is disabled here and below. Stored content is kept.",
    review: "Manage nightly review",
    title: "Memory book",
    view: "Notes",
    empty: "No notes yet.",
    read: "Read notes",
    write: "Edit notes",
  },
  de: {
    access: "Memory-Zugriff",
    unavailable:
      "Memory ist hier und darunter deaktiviert. Die Notizbücher bleiben erhalten.",
    review: "Nächtliche Überprüfung verwalten",
    title: "Notizbuch",
    view: "Notizen",
    empty: "Noch keine Notizen.",
    read: "Notizen lesen",
    write: "Notizen bearbeiten",
  },
});
export const key = str({ min: 1, max: 64 });
const version = { revision: key, date: str({ max: 32 }) };
export const change = {
  key,
  expected: str({ max: 64 }),
  text: str({ max: textLimit }),
  source: str({ max: 150 }),
  ...version,
};
export const mergeFields = {
  keep: key,
  drop: key,
  keepRevision: str(),
  dropRevision: str(),
  text: str({ min: 1, max: textLimit }),
};
export const merge = { ...mergeFields, ...version };
const mergeInput = obj(merge);
export type Merge = Static<typeof mergeInput>;
// A presence marker only: no content, settings or extra permissions.
export const Availability = memory.thing("availability", {
  version: 1,
  override: true,
  placeAtLeast: admin,
  seed: { name: "Memory access", input: {} },
  input: obj({}),
  ticks: {
    read: { atLeast: viewer, label: labels.message("access"), gives: [] },
  },
});
export function visible(row: ThingListRow) {
  return row.available && row.letIn && !row.hidden && !row.blocked;
}
export const Book = memory.thing("book", {
  version: 2,
  make: { atLeast: editor },
  input: obj({}),
  state: { data: str(), dream: str() },
  methods: {
    reviewBook: method(
      obj({ action: oneOf("enable", "disable", "run") }),
      str(),
    ),
    loadNotes: method(obj({ json: str({ max: transferLimit }) }), str()),
    merge: method(mergeInput, str()),
    change: method(obj(change), str()),
  },
  events: {},
  ticks: {
    read: {
      label: labels.message("read"),
      atLeast: viewer,
      gives: ["data", "dream"],
    },
    review: {
      label: labels.message("review"),
      atLeast: editor,
      for: "people",
      gives: ["read", "reviewBook"],
    },
    write: {
      label: labels.message("write"),
      atLeast: editor,
      gives: ["read", "change", "merge", "loadNotes"],
    },
  },
});
export const book = str<IdOf<typeof Book>>();
