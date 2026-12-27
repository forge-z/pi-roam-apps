import { randomUUID } from "node:crypto";
import type {
  SessionId,
  PersonId,
  Ctx,
  PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import type { store } from "./store.ts";
import type { requirePrivate } from "./private.ts";
import type { Batch, Outcome } from "./contract.ts";
import { change } from "./core.ts";

type DB = ReturnType<typeof store>;
type Pair = { target: string; account?: string; returns?: unknown };
const stale = {
  count: 0,
  eligible: 0,
  message: "Selection changed or expired. Review the bots again.",
};

// Called only by the owner-facing panel. Never enumerate Telegram accounts or
// authorize a new destination. A preview is scoped to its exact private anchor.
export function batchControl(
  current: () => DB | undefined,
  target: (session: string, person: string) => Pair | undefined,
  guard: typeof requirePrivate,
) {
  const pending = new Map<
    SessionId,
    { id: string; stamp: string; until: number }
  >();
  return async (
    anchor: SessionId,
    person: PersonId,
    input: Batch,
    ctx: Ctx<PiRoamPrincipal>,
  ): Promise<Outcome> => {
    const db = current();
    if (
      !db ||
      ctx.principal?.kind !== "person" ||
      ctx.principal.person !== person
    )
      throw Error("Owner required");
    const { action, ticket } = input;
    const proof = pending.get(anchor);
    if (
      ticket !== undefined &&
      (!proof || ticket !== proof.id || proof.until <= Date.now())
    )
      return stale;
    pending.delete(anchor);
    const stops: (() => void)[] = [];
    let revoked = false;
    const watch = {
      revoke: () => {
        revoked = true;
      },
      cleanup: (f: () => void) => stops.push(f),
    };
    try {
      await guard(anchor, ctx, watch);
      const group = target(anchor, person)?.account;
      if (!group)
        return {
          ...stale,
          message: "A verified private Telegram pairing is required.",
        };
      const collect = () =>
        db.paired(person).filter((row) => {
          const pair = target(row.session, person);
          return (
            pair?.account === group &&
            pair.target === row.pin &&
            (action !== "returnsOn" || typeof pair.returns === "function")
          );
        });
      const candidates = collect();
      if (
        !candidates.some((r) => r.session === anchor) ||
        candidates.length > 32
      )
        return {
          ...stale,
          message:
            "Start from an active private bot with matching alerts and source.",
        };
      const entries = [];
      for (const row of candidates) {
        if (row.session !== anchor) {
          try {
            await guard(row.session as SessionId, ctx, watch);
          } catch {
            continue;
          }
        }
        entries.push(row);
      }
      const selected = entries.filter((r) => {
        const on = action.startsWith("returns")
          ? r.returnsActive
          : action.startsWith("tasks")
            ? r.tasks
            : r.goals;
        return !!on !== action.endsWith("On");
      });
      const safe = () =>
        !revoked &&
        !ctx.abortSignal?.aborted &&
        db === current() &&
        JSON.stringify(collect()) === JSON.stringify(candidates);
      if (!safe()) return stale;
      const stamp = JSON.stringify([anchor, person, group, action, entries]);
      const count = selected.length,
        eligible = entries.length;
      if (ticket === undefined) {
        if (!count)
          return {
            count,
            eligible,
            message: "All eligible bots already have this setting.",
          };
        const id = randomUUID();
        for (const [session, p] of pending)
          if (p.until <= Date.now()) pending.delete(session);
        pending.set(anchor, { id, stamp, until: Date.now() + 120000 });
        return { count, eligible, message: "", ticket: id };
      }
      if (proof?.stamp !== stamp || !count || proof.until <= Date.now())
        return stale;
      // Recheck under the SQLite write lock; no awaits or remote calls in the write loop.
      const now = Date.now();
      db.atomic(() => {
        if (!safe()) throw Error("Refresh");
        for (const row of selected) {
          const data = db.get(row.session, person);
          if (
            !data ||
            data.paused ||
            data.pin !== row.pin ||
            change(
              data,
              { action, revision: row.revision },
              undefined,
              now,
              row.pin,
            )
          )
            throw Error("Refresh");
          db.put(row.session, person, data);
        }
      });
      return {
        count,
        eligible,
        message: `Updated ${count} of ${eligible} eligible bots.`,
      };
    } finally {
      for (const stop of stops) stop();
    }
  };
}
