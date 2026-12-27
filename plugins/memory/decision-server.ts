import { randomUUID } from "node:crypto";
import {
  allow,
  constant,
  deny,
  method,
  obj,
  SessionId,
  str,
  ThingsList,
  until,
  withTicks,
  type Ctx,
  type FacetHost,
  type PiRoamPrincipal,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { Book, book } from "./contract.ts";
import { requireAccess } from "./availability.ts";
import { memory } from "./plugin.ts";
import { enabled } from "./automatic.ts";
import { requirePrivate } from "./private.ts";
import {
  apply,
  decisionChange,
  DecisionControls,
  decisionContext,
  DecisionLookup,
  empty,
  lookup,
  lookupFields,
  type Ledger,
} from "./decisions.ts";

// Deliberately outside Book.data: neither a reader nor generic note tools can see decision records.
const scope = { book, session: SessionId, person: str() };
const Rows = memory.table("decisions", {
  version: 1,
  key: ["book"],
  columns: { ...scope, data: str() },
});
export const Decisions = memory.local("decisions-store", {
  version: 1,
  params: {},
  members: {
    change: method(obj({ ...scope, input: decisionChange }), str()),
    read: method(obj({ session: SessionId, ...lookupFields }), str()),
    clear: method(obj({ book })),
  },
});
async function check(
  session: SessionId,
  id: Static<typeof book>,
  ctx: Ctx<PiRoamPrincipal>,
  request?: Static<typeof lookup>,
) {
  await requireAccess(session, ctx);
  const list = await ctx.get(ThingsList, {
    workspace: session,
    kind: Book.name,
    from: "here",
  });
  const { rows } = await until(list.list, (v) => v !== undefined, ctx);
  if (!rows.some((r) => r.thing === id && !r.from && !r.hidden && r.available))
    throw Error("Local notebook required");
  const { owner, agentThing } = await requirePrivate(session, ctx, id);
  const ref = withTicks(
    await ctx.get(Book.contract, { workspace: session, thing: id }),
    "write",
  );
  if (!ref) throw Error("Notebook unavailable");
  if (request) {
    const agent = await ctx.get(AgentKind.contract, {
      workspace: session,
      thing: agentThing,
    });
    const main = await until(agent.main, (v) => v !== undefined, ctx);
    if (
      !main ||
      main !== request.main ||
      owner !== request.person ||
      !enabled(ref.data.value, owner)
    )
      throw Error("Recall unavailable");
  }
}
export function decisionServer(host: FacetHost<PiRoamPrincipal>) {
  host.serve(Decisions, (_, self) => {
    const table = self.table(Rows);
    return {
      change: ({ book, session, person, input }, ctx) =>
        self.tx(async (tx) => {
          const row = await tx.get(table, { book });
          if (row && (row.person !== person || row.session !== session))
            throw Error("Different scope");
          const current: Ledger = row ? JSON.parse(row.data) : empty;
          const { next, status } = apply(
            current,
            input,
            randomUUID(),
            new Date().toISOString(),
          );
          if (next)
            tx.put(table, {
              book,
              session,
              person,
              data: JSON.stringify(next),
            });
          return JSON.stringify({ ledger: next ?? current, status });
        }, ctx),
      read: ({ book, session, person, key }, ctx) =>
        self.tx(async (tx) => {
          const row = await tx.get(table, { book });
          return row && row.person === person && row.session === session
            ? decisionContext(JSON.parse(row.data), key)
            : "";
        }, ctx),
      clear: ({ book }, ctx) =>
        self.tx(async (tx) => {
          tx.delete(table, { book });
          return null;
        }, ctx),
    };
  });
  host.serve(
    DecisionControls,
    ({ session, book }, who, _, self) => {
      const store = self.get(Decisions, {});
      return {
        change: async (input, ctx) => {
          if (who.kind !== "person") throw Error("Owner only");
          await check(session, book, ctx);
          const answer = await store.change(
            { session, book, person: who.person, input },
            ctx,
          );
          await check(session, book, ctx);
          return answer;
        },
      };
    },
    { admit: admitOwner, untraced: true },
  );
  host.serve(
    DecisionLookup,
    (_, __, { session }, self) => {
      const store = self.get(Decisions, {});
      return {
        read: async (input, ctx) => {
          await check(session, input.book, ctx, input);
          const result = await store.read({ ...input, session }, ctx);
          await check(session, input.book, ctx, input);
          return result;
        },
      };
    },
    {
      admit: (_, p) =>
        constant(
          p.kind === "worker"
            ? allow({ session: p.session })
            : deny("Workers only"),
        ),
      untraced: true,
    },
  );
}
