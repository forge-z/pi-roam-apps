import type { DatabaseSync } from "node:sqlite";
import { advance } from "./window.ts";

// A distinct namespace keeps older schedulers from executing a filtered
// window as an unconditional AI task (or as a literal reminder).
export const predicate = "delivery-v1";
export const watchScope = (scope: string) => predicate + ":" + scope;
export const watchText =
  "Diagnose new failed or uncertain scheduled deliveries in this pairing.";

type Watch = {
  id: number;
  target?: string | null;
  mode: string;
  clock: string;
  zone: string;
  remaining?: number | null;
  due: number;
  budget?: number;
  expires?: number;
};

export function deliveryGate(db: DatabaseSync) {
  // Only two *transitions* qualify. A diagnostic has its own history states;
  // its failures, ambiguous starts and all existing history are ineligible.
  // Keep evidence independent of the rotating 50-row history, with no bodies.
  db.exec(`CREATE TABLE IF NOT EXISTS delivery_evidence(
    watch INTEGER NOT NULL, ticket INTEGER NOT NULL, source INTEGER NOT NULL,
    at INTEGER NOT NULL, status TEXT NOT NULL, PRIMARY KEY(watch,ticket));
    CREATE TRIGGER IF NOT EXISTS delivery_capture AFTER UPDATE OF status ON history
    WHEN (OLD.status='unknown' AND NEW.status='failed') OR
         (OLD.status='answered' AND NEW.status='delivery uncertain') BEGIN
      INSERT OR IGNORE INTO delivery_evidence
        SELECT id,NEW.rowid,NEW.id,NEW.at,NEW.status FROM reminders
        WHERE scope='${predicate}:'||NEW.scope AND mode='${predicate}' AND paused=0
        AND id<>NEW.id AND approved<=NEW.at AND expires>NEW.at;
    END;
    CREATE TRIGGER IF NOT EXISTS delivery_bound AFTER INSERT ON delivery_evidence BEGIN
      DELETE FROM delivery_evidence WHERE watch=NEW.watch AND ticket NOT IN (
        SELECT ticket FROM delivery_evidence WHERE watch=NEW.watch ORDER BY ticket DESC LIMIT 8
      );
    END;
    CREATE TRIGGER IF NOT EXISTS delivery_remove AFTER DELETE ON reminders WHEN OLD.mode='${predicate}' BEGIN
      DELETE FROM delivery_evidence WHERE watch=OLD.id;
    END;
    CREATE TRIGGER IF NOT EXISTS delivery_stop AFTER UPDATE OF paused ON reminders WHEN NEW.mode='${predicate}' AND NEW.paused=1 BEGIN
      DELETE FROM delivery_evidence WHERE watch=OLD.id;
    END;`);

  // Caller holds BEGIN IMMEDIATE. Every elapsed slot costs a check, but only
  // a nonempty eligible batch consumes a turn. A committed claim never retries.
  return function claim(
    r: Watch,
    target: string,
    now: number,
    record: (status: string) => number,
  ) {
    if (
      r.mode !== predicate ||
      !r.remaining ||
      !r.budget ||
      !r.expires ||
      !target ||
      r.target !== "isolated:" + target
    ) {
      db.prepare(
        "UPDATE reminders SET paused=1,target=NULL,revision=revision+1 WHERE id=?",
      ).run(r.id);
      record("watch paused");
      return null;
    }
    if (now >= r.expires) {
      db.prepare("DELETE FROM reminders WHERE id=?").run(r.id);
      record("watch expired");
      return null;
    }
    const slot = advance(now, r.due, r.remaining, r.clock, r.zone);
    const evidence = slot.skip
      ? []
      : db
          .prepare(
            "SELECT source AS id,at,status FROM delivery_evidence WHERE watch=? ORDER BY ticket LIMIT 8",
          )
          .all(r.id);
    if (evidence.length)
      db.prepare("DELETE FROM delivery_evidence WHERE watch=?").run(r.id);
    const budget = r.budget - Number(evidence.length > 0);
    if (!budget || !slot.remaining || slot.due >= r.expires)
      db.prepare("DELETE FROM reminders WHERE id=?").run(r.id);
    else
      db.prepare(
        "UPDATE reminders SET due=?,remaining=?,budget=? WHERE id=?",
      ).run(slot.due, slot.remaining, budget, r.id);
    if (!evidence.length) {
      record(slot.skip ? "watch skipped" : "no new delivery failures");
      return null;
    }
    return {
      id: r.id,
      ticket: record("diagnostic claimed"),
      predicate,
      isolated: true,
      evidence,
    };
  };
}
