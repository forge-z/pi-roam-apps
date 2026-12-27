import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import {
  contribute,
  defineFacet,
  eq,
  json,
  method,
  obj,
  PersonId,
  SessionId,
  uuidv7,
} from "@earendil-works/pi-roam/v1";
import {
  admitOwner,
  PersonsRemoved,
  Things,
} from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { crm, prefFirst, Availability } from "./plugin.ts";
import { board, command, result, Review } from "./contract.ts";
import { requirePrivate } from "./private.ts";
import { change } from "./core.ts";

const Store = crm.local("store", {
  version: 1,
  params: {},
  members: {
    apply: method(
      obj({ session: SessionId, person: PersonId, input: command }),
      result,
    ),
    forgetSession: method(obj({ session: SessionId })),
    forgetPerson: method(obj({ person: PersonId })),
  },
});
const Boards = crm.table("boards", {
  version: 1,
  columns: {
    session: SessionId,
    person: PersonId,
    data: json(board, { version: 1 }),
  },
  key: ["session", "person"],
});
export default defineFacet((host, facet) => {
  thingServer(host, Availability, { implement: () => ({}) });
  facet.contribute(Preferences, [prefFirst]);
  host.serve(
    Store,
    (_, self) => {
      const rows = self.table(Boards);
      return {
        apply: ({ session, person, input }, ctx) =>
          self.tx(async (tx) => {
            const current = (await tx.get(rows, { session, person }))?.data ?? {
              revision: 0,
              entries: [],
            };
            const answer = change(
              current,
              input,
              uuidv7,
              new Date().toISOString(),
            );
            if (answer.board.revision !== current.revision)
              tx.put(rows, { session, person, data: answer.board });
            return answer;
          }, ctx),
        forgetSession: ({ session }, ctx) =>
          self.tx(async (tx) => {
            tx.deleteWhere(rows, (r) => eq(r.session, session));
            return null;
          }, ctx),
        forgetPerson: ({ person }, ctx) =>
          self.tx(async (tx) => {
            tx.deleteWhere(rows, (r) => eq(r.person, person));
            return null;
          }, ctx),
      };
    },
    { untraced: true },
  );
  contribute(host, crm.id("forget"), (self) => {
    const store = self.get(Store, {});
    self.contribute(SessionRemoved, async (session, ctx) => {
      await store.forgetSession({ session }, ctx);
    });
    self.contribute(PersonsRemoved, async (persons, ctx) => {
      for (const person of persons) await store.forgetPerson({ person }, ctx);
    });
  });
  host.serve(
    Review,
    ({ session }, principal) => ({
      change: async (input, ctx) => {
        if (principal.kind !== "person") throw Error("Unavailable");
        const store = await ctx.get(Store, {});
        await requirePrivate(session, ctx);
        const answer = await store.apply(
          { session, person: principal.person, input },
          ctx,
        );
        // A transaction started before permanent removal can commit after its cleanup.
        if (input.action !== "get" && !answer.message) {
          const found = await (
            await ctx.get(Things, {})
          ).archivedOf({ workspaces: [session] }, ctx);
          if (!found.some((row) => row.workspace === session)) {
            await store.forgetSession({ session }, ctx);
            throw Error("Session removed");
          }
        }
        await requirePrivate(session, ctx);
        return answer;
      },
    }),
    { admit: admitOwner, untraced: true },
  );
});
