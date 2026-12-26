import {
  bool,
  eq,
  int,
  json,
  lt,
  method,
  obj,
  oneOf,
  opt,
  PersonId,
  SessionId,
  str,
  type FacetHost,
  type PiRoamPrincipal,
  type Static,
} from "@earendil-works/pi-roam/v1";
import { goals } from "./plugin.ts";
import { evidence } from "./contract.ts";
import { expires } from "./core.ts";

// A passive assessment, not a serialized Job. No turn, grant, budget, dispatch
// identity, checklist steps or pairing can be recovered from this table.
const assessment = obj({
  stamp: str({ min: 36, max: 36 }),
  status: oneOf("Unknown", "Unverified", "Verified"),
  goal: str({ max: 180 }),
  match: str({ max: 64 }),
  objective: obj({
    criterion: str({ max: 240 }),
    due: str({ max: 24 }),
    evidence: opt(evidence),
    verifiedAt: opt(str({ max: 24 })),
  }),
});
export type Assessment = Static<typeof assessment>;
const scope = { session: SessionId, person: PersonId };
const Reviews = goals.table("reviews", {
  version: 1,
  columns: {
    ...scope,
    expiresAt: int(),
    data: json(assessment, { version: 1 }),
  },
  key: ["session", "person"],
  indexes: { by_expiry: ["expiresAt"] },
});
export const Store = goals.local("review-store", {
  version: 1,
  params: {},
  members: {
    read: method(obj(scope), obj({ review: opt(assessment) })),
    swap: method(
      obj({ ...scope, expected: str(), next: opt(assessment) }),
      bool(),
    ),
    forgetSession: method(obj({ session: SessionId })),
    forgetPerson: method(obj({ person: PersonId })),
    sweep: method(obj({})),
  },
});
export function serveReviews(host: FacetHost<PiRoamPrincipal>) {
  host.serve(
    Store,
    (_, self) => {
      const rows = self.table(Reviews);
      return {
        read: (key, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(rows, key);
            if (row && row.expiresAt <= Date.now()) {
              tx.delete(rows, key);
              return {};
            }
            return { review: row?.data };
          }, ctx),
        // Even a delayed final step or owner click cannot recreate a removed row.
        swap: ({ expected, next, ...key }, ctx) =>
          self.tx(async (tx) => {
            const row = await tx.get(rows, key);
            const now = Date.now();
            if (row && row.expiresAt <= now) {
              tx.delete(rows, key);
              return false;
            }
            if ((row?.data.stamp ?? "") !== expected) return false;
            if (next) {
              const expiresAt = expires(next.objective.due);
              if (!(expiresAt > now)) return false;
              tx.put(rows, { ...key, expiresAt, data: next });
            } else tx.delete(rows, key);
            return true;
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
        sweep: (_, ctx) =>
          self.tx(async (tx) => {
            tx.deleteWhere(rows, (r) => lt(r.expiresAt, Date.now() + 1));
            return null;
          }, ctx),
      };
    },
    { untraced: true },
  );
}
