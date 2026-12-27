import { access, requireAccess } from "./availability.ts";
import { Decisions, decisionServer } from "./decision-server.ts";
import { botServer } from "./bot-server.ts";
import { due, summarize } from "./dream.ts";
import { contribute, untilAborted } from "@earendil-works/pi-roam/v1";
import { channel } from "node:diagnostics_channel";
import { importNotes, transferLimit } from "./transfer.ts";
import { consolidate } from "./curate.ts";
import {
  ThingPlace,
  constant,
  allow,
  deny,
  defineFacet,
  eq,
  queries,
  query,
  obj,
  str,
  method,
} from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import {
  Availability,
  Reports,
  Book,
  book,
  change,
  merge,
} from "./contract.ts";
import { memory } from "./plugin.ts";
import { update } from "./core.ts";
const Rows = memory.table("books", {
  version: 1,
  columns: { book, data: str() },
  key: ["book"],
});
const Reviews = memory.table("dream", {
  version: 1,
  columns: { book, report: str() },
  key: ["book"],
});
const Store = memory.local("store", {
  version: 2,
  params: {},
  members: {
    reports: queries(obj({ report: str() }), { one: obj({ book }) }),
    review: method(obj({ book, action: str() }), str()),
    nightly: method(obj({})),
    rows: queries(obj({ data: str() }), { one: obj({ book }) }),
    loadNotes: method(obj({ book, json: str({ max: transferLimit }) }), str()),
    merge: method(obj({ book, ...merge }), str()),
    edit: method(obj({ book, ...change }), str()),
    clear: method(obj({ book })),
  },
});
export default defineFacet((host) => {
  botServer(host);
  decisionServer(host);
  host.serve(
    Reports,
    (_, __, { session }) => ({
      context: async (input, ctx) => {
        await requireAccess(session, ctx);
        const offers: (() => Promise<string>)[] = [];
        channel("forge.telegram.reports.v1").publish({
          ...input,
          session,
          offers,
        });
        return offers.length === 1 ? offers[0]!() : "";
      },
    }),
    {
      admit: (_, who) =>
        constant(
          who.kind === "worker"
            ? allow({ session: who.session })
            : deny("Workers only"),
        ),
      untraced: true,
    },
  );
  host.serve(Store, (_, self) => {
    const rows = self.table(Rows),
      reports = self.table(Reviews);
    return {
      reports: self.queries(
        reports,
        { map: ({ report }) => ({ report }), reads: ["report"] },
        { one: ({ book }) => query(Reviews).where((r) => eq(r.book, book)) },
      ),
      review: ({ book, action }, ctx) =>
        self.tx(async (tx) => {
          if (action === "disable") {
            tx.delete(reports, { book });
            return "off";
          }
          const existing = await tx.get(reports, { book });
          if (action === "run" && !existing) return "off";
          const current = await tx.get(rows, { book });
          tx.put(reports, {
            book,
            report: JSON.stringify(
              summarize(current?.data ?? "[]", Date.now()),
            ),
          });
          return "reviewed";
        }, ctx),
      nightly: async (_, ctx) => {
        // Review only at the book's current home. Never hold a transaction across a lookup.
        const now = Date.now();
        const pending = await self.tx(async (tx) => {
          const books = [];
          for await (const row of tx.rows(reports, query(Reviews))) {
            if (due(JSON.parse(row.report).at, now)) books.push(row.book);
          }
          return books;
        }, ctx);
        for (const book of pending) {
          try {
            const place = await ctx.get(ThingPlace, { thing: book });
            await requireAccess(place.workspace.value, ctx);
          } catch {
            ctx.abortSignal?.throwIfAborted();
            continue;
          }
          await self.tx(async (tx) => {
            const report = await tx.get(reports, { book });
            if (!report || !due(JSON.parse(report.report).at, now)) return null;
            const current = await tx.get(rows, { book });
            tx.update(
              reports,
              { book },
              { report: JSON.stringify(summarize(current?.data ?? "[]", now)) },
            );
            return null;
          }, ctx);
        }
        return null;
      },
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
          tx.delete(reports, { book });
          tx.delete(rows, { book });
          return null;
        }, ctx),
    };
  });
  contribute(host, memory.id("nightly"), (self) => {
    const store = self.get(Store, {});
    self.onLive(async (ctx) => {
      const clock = channel("forge.scheduler.maintenance.v1");
      const tick = () => {
        void store.nightly({}, ctx).catch(() => {
          if (!ctx.abortSignal?.aborted)
            console.warn("Memory: nightly review unavailable");
        });
      };
      clock.subscribe(tick);
      try {
        await untilAborted(ctx);
      } finally {
        clock.unsubscribe(tick);
      }
    });
  });
  thingServer(host, Availability, { implement: () => ({}) });
  thingServer(host, Book, {
    making: ({ workspace }, ctx) => requireAccess(workspace, ctx),
    implement: ({ thing, self, workspace, caller }) => {
      const allowed = access(self, workspace, caller);
      const store = self.get(Store, {});
      return {
        dream: () =>
          self.derive(
            [
              allowed,
              self.liveQuery(store.reports.one, { book: thing }, { first: 1 }),
            ],
            ([on, { rows }]) => (on ? (rows[0]?.report ?? "") : ""),
          ),
        reviewBook: async ({ action }, ctx) => {
          await requireAccess(workspace, ctx);
          return caller.kind === "person"
            ? store.review({ book: thing, action }, ctx)
            : "denied";
        },
        data: () =>
          self.derive(
            [
              allowed,
              self.liveQuery(store.rows.one, { book: thing }, { first: 1 }),
            ],
            ([on, { rows }]) => (on ? (rows[0]?.data ?? "[]") : "[]"),
          ),
        loadNotes: async (input, ctx) => {
          await requireAccess(workspace, ctx);
          return store.loadNotes({ book: thing, ...input }, ctx);
        },
        merge: async (input, ctx) => {
          await requireAccess(workspace, ctx);
          return store.merge({ book: thing, ...input }, ctx);
        },
        change: async (input, ctx) => {
          await requireAccess(workspace, ctx);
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
      await (await ctx.get(Decisions, {})).clear({ book: thing }, ctx);
      await (await ctx.get(Store, {})).clear({ book: thing }, ctx);
    },
  });
});
