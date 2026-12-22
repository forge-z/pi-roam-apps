import { channel } from "node:diagnostics_channel";
import { importNotes } from "./transfer.ts";
import { consolidate } from "./curate.ts";
import {
  defineFacet,
  eq,
  queries,
  query,
  obj,
  str,
  method,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Book, book, change, merge } from "./contract.ts";
import { memory } from "./plugin.ts";
import { update } from "./core.ts";
const Rows = memory.table("books", {
  version: 1,
  columns: { book, data: str() },
  key: ["book"],
});
const Store = memory.local("store", {
  version: 1,
  params: {},
  members: {
    rows: queries(obj({ data: str() }), { one: obj({ book }) }),
    loadNotes: method(obj({ book, json: str({ max: 100000 }) }), str()),
    merge: method(obj({ book, ...merge }), str()),
    edit: method(obj({ book, ...change }), str()),
    clear: method(obj({ book })),
  },
});
export default defineFacet((host) => {
  host.serve(Store, (_, self) => {
    const rows = self.table(Rows);
    return {
      rows: self.queries(
        rows,
        { map: ({ data }) => ({ data }), reads: ["data"] },
        { one: ({ book }) => query(Rows).where((r) => eq(r.book, book)) },
      ),
      loadNotes: ({ book, json }, ctx) =>
        self.tx(async (tx) => {
          const old = await tx.get(rows, { book });
          const r = importNotes(old?.data ?? "[]", json);
          if (r.data) {
            if (old) tx.update(rows, { book }, { data: r.data });
            else tx.put(rows, { book, data: r.data });
          }
          return r.status;
        }, ctx),
      merge: ({ book, ...input }, ctx) =>
        self.tx(async (tx) => {
          const old = await tx.get(rows, { book });
          const result = consolidate(old?.data ?? "[]", input);
          if (result.data !== undefined)
            tx.update(rows, { book }, { data: result.data });
          return result.status;
        }, ctx),
      edit: ({ book, ...input }, ctx) =>
        self.tx(async (tx) => {
          const old = await tx.get(rows, { book });
          const { data, status } = update(old?.data ?? "[]", input);
          if (data !== undefined) {
            if (old) tx.update(rows, { book }, { data });
            else tx.put(rows, { book, data });
          }
          return status;
        }, ctx),
      clear: ({ book }, ctx) =>
        self.tx(async (tx) => {
          tx.delete(rows, { book });
          return null;
        }, ctx),
    };
  });
  thingServer(host, Book, {
    implement: ({ thing, self, workspace, caller }) => {
      const store = self.get(Store, {});
      return {
        data: () =>
          self.derive(
            [self.liveQuery(store.rows.one, { book: thing }, { first: 1 })],
            ([{ rows }]) => rows[0]?.data ?? "[]",
          ),
        loadNotes: (input, ctx) =>
          store.loadNotes({ book: thing, ...input }, ctx),
        merge: (input, ctx) => store.merge({ book: thing, ...input }, ctx),
        change: async (input, ctx) => {
          // Resolve once, at consent time. Persist the exact pin, never a wildcard.
          if (input.key === "memory.telegram" && input.text === "current") {
            const [, person, session] = input.source.split(":");
            if (
              caller.kind !== "agent" ||
              String(caller.session) !== session ||
              workspace !== session ||
              input.source !== "bridge:" + person + ":" + session
            )
              return "unavailable";
            const matches: string[] = [];
            channel("forge.telegram.memory.v1").publish({
              session,
              person,
              matches,
            });
            if (matches.length !== 1 || !/^\d{4,16}:\d{1,16}$/.test(matches[0]))
              return "unavailable";
            input = { ...input, text: matches[0] };
          }
          return store.edit({ book: thing, ...input }, ctx);
        },
      };
    },
    deleted: async (thing, ctx) => {
      await (await ctx.get(Store, {})).clear({ book: thing }, ctx);
    },
  });
});
