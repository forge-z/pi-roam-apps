import {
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
} from "@earendil-works/pi-roam/v1";
import { transferLimit } from "./transfer.ts";
import { memory } from "./plugin.ts";
export const Reports = memory.remote("recent-reports", {
  version: 1,
  params: {},
  hostAddress: () => Server(),
  admission: obj({ session: SessionId }),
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
    review: "Manage nightly review",
    title: "Memory book",
    view: "Notes",
    empty: "No notes yet.",
    read: "Read notes",
    write: "Edit notes",
  },
  de: {
    review: "Nächtliche Überprüfung verwalten",
    title: "Notizbuch",
    view: "Notizen",
    empty: "Noch keine Notizen.",
    read: "Notizen lesen",
    write: "Notizen bearbeiten",
  },
});
export const key = str({ min: 1, max: 64 });
export const change = {
  key,
  expected: str({ max: 64 }),
  text: str({ max: 500 }),
  source: str({ max: 150 }),
  revision: str({ min: 1, max: 64 }),
  date: str({ max: 32 }),
};
export const merge = {
  keep: key,
  drop: key,
  keepRevision: str(),
  dropRevision: str(),
  text: str({ min: 1, max: 500 }),
  revision: str({ min: 1, max: 64 }),
  date: str({ max: 32 }),
};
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
    merge: method(obj(merge), str()),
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
