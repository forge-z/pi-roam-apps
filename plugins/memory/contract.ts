import {
  editor,
  viewer,
  str,
  obj,
  method,
  type IdOf,
} from "@earendil-works/pi-roam/v1";
import { memory } from "./plugin.ts";
export const BookView = memory.view("notes");
export const labels = memory.messages({
  en: {
    title: "Memory book",
    view: "Notes",
    empty: "No notes yet.",
    read: "Read notes",
    write: "Edit notes",
  },
  de: {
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
  version: 1,
  make: { atLeast: editor },
  input: obj({}),
  state: { data: str() },
  methods: {
    loadNotes: method(obj({ json: str({ max: 100000 }) }), str()),
    merge: method(obj(merge), str()),
    change: method(obj(change), str()),
  },
  events: {},
  ticks: {
    read: { label: labels.message("read"), atLeast: viewer, gives: ["data"] },
    write: {
      label: labels.message("write"),
      atLeast: editor,
      gives: ["read", "change", "merge", "loadNotes"],
    },
  },
});
export const book = str<IdOf<typeof Book>>();
