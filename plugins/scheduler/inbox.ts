import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { advance, grid, nextSlot } from "./window.ts";

// Local library only. Neither facet imports this. A future trusted host must
// supply both a live private owner grant and a reader scoped to ONE stream.
// These are opaque non-secret handles, never names, tokens or message data.
type Binding = { owner: string; destination: string; source: string };
type Access = {
  approved: (exactReview: string) => boolean;
  read: (request: {
    source: string;
    after: number | null; // null: establish the head, never fetch old IDs
    limit: number;
    signal: AbortSignal;
  }) => Promise<unknown>;
};
type State = {
  clock: string;
  zone: string;
  due: number;
  expires: number;
  remaining: number;
  budget: number;
  cursor: number;
  head: number;
  seen: string;
};
const limit = 16;
const notice = "Bot Inbox: new messages. Open the inbox to review.";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const handle = (s: unknown): s is string =>
  typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);

// A stream is immutable and gap-free, one position per inbound creation.
// Accept only the next bounded prefix, not a newest-first list or thread.
function page(value: unknown, source: string, state?: State) {
  const p = value as Record<string, unknown>;
  if (
    !p ||
    typeof p !== "object" ||
    Array.isArray(p) ||
    Object.keys(p).length !== (state ? 4 : 2) ||
    !Object.hasOwn(p, "source") ||
    !Object.hasOwn(p, "head") ||
    p.source !== source ||
    typeof p.head !== "number" ||
    !Number.isSafeInteger(p.head) ||
    p.head < (state?.head ?? 0)
  )
    throw Error();
  const ids: string[] = [];
  if (state) {
    if (
      !Object.hasOwn(p, "after") ||
      !Object.hasOwn(p, "ids") ||
      p.after !== state.cursor ||
      !Array.isArray(p.ids) ||
      p.ids.length !== Math.min(limit, p.head - state.cursor)
    )
      throw Error();
    for (let i = 0; i < p.ids.length; i++) {
      const id = p.ids[i];
      if (!handle(id)) throw Error();
      ids.push(digest(id));
    }
  }
  return { head: p.head, ids };
}

export function botInbox(
  db: DatabaseSync,
  { owner, destination, source }: Binding,
  access: Access,
  now = Date.now,
) {
  if (![owner, destination, source].every(handle))
    throw Error("Invalid binding");
  const scope = digest(JSON.stringify([owner, destination, source]));
  // No authority in SQLite: even restoring a cursor needs a live grant.
  db.exec(`CREATE TABLE IF NOT EXISTS inbox_v1(
    scope TEXT PRIMARY KEY, review TEXT NOT NULL, expires INTEGER NOT NULL,
    clock TEXT NOT NULL, zone TEXT NOT NULL, due INTEGER NOT NULL,
    remaining INTEGER NOT NULL, budget INTEGER NOT NULL,
    cursor INTEGER, head INTEGER, seen TEXT NOT NULL) STRICT`);
  let pending: { review: string; until: number } | undefined;

  function prepare(clock: string, zone: string, checks: number) {
    const at = now();
    const expires = at + 86400000;
    if (
      typeof clock !== "string" ||
      typeof zone !== "string" ||
      !/^[A-Za-z0-9_+/-]{1,64}$/.test(zone) ||
      !Number.isSafeInteger(checks) ||
      checks < 1 ||
      checks > grid(clock).slots
    )
      throw Error("Invalid Bot Inbox window");
    const due = nextSlot(at, clock, zone);
    if (due >= expires) throw Error("Choose a slot within 24 hours");
    const until = Math.min(due, at + 900000);
    const review = JSON.stringify({
      kind: "bot-inbox-new-v1",
      nonce: randomUUID(),
      owner,
      destination,
      source,
      clock,
      zone,
      approveBefore: until,
      due,
      expires,
      checks,
      baselineReads: 1,
      limit,
      budget: Math.min(3, checks),
      notice,
    });
    pending = { review, until };
    return review;
  }

  function revoke(review: string) {
    if (pending?.review === review) pending = undefined;
    db.prepare("DELETE FROM inbox_v1 WHERE scope=? AND review=?").run(
      scope,
      digest(review),
    );
  }

  function authorized(review: string) {
    try {
      return access.approved(review) === true;
    } catch {
      return false;
    }
  }

  async function read(review: string, state?: State) {
    const signal = AbortSignal.timeout(5000);
    try {
      const response = await Promise.race([
        access.read({
          source,
          after: state?.cursor ?? null,
          limit: state ? limit : 0,
          signal,
        }),
        new Promise<never>((_, reject) =>
          signal.addEventListener("abort", () => reject()),
        ),
      ]);
      const result = page(response, source, state);
      if (signal.aborted) throw Error();
      return result;
    } catch {
      revoke(review);
      throw Error("Bot Inbox read stopped; new review required");
    }
  }

  // Conditional writes must commit independently, never inside a caller's
  // rollbackable transaction. No transaction spans a reader call.
  function requireAutocommit() {
    if (db.isTransaction) throw Error("Bot Inbox needs an idle connection");
  }
  function verifyAfterRead(review: string, before: number) {
    requireAutocommit();
    if (now() >= before || !authorized(review)) {
      revoke(review);
      throw Error("Bot Inbox authorization ended");
    }
  }
  async function start(review: string) {
    requireAutocommit();
    if (!pending || pending.review !== review) return false;
    const { until } = pending;
    pending = undefined;
    if (now() >= until || !authorized(review)) return false;
    const { expires, clock, zone, due, checks, budget } = JSON.parse(review);
    const key = digest(review);
    db.prepare("DELETE FROM inbox_v1 WHERE expires<=?").run(now());
    if (
      !db
        .prepare(
          `INSERT OR IGNORE INTO inbox_v1
        VALUES(?,?,?,?,?,?,?,?,NULL,NULL,'[]')`,
        )
        .run(scope, key, expires, clock, zone, due, checks, budget).changes
    )
      return false;
    const { head } = await read(review);
    verifyAfterRead(review, until);
    return !!db
      .prepare(
        `UPDATE inbox_v1 SET cursor=?,head=?
      WHERE scope=? AND review=? AND cursor IS NULL`,
      )
      .run(head, head, scope, key).changes;
  }

  async function check(review: string) {
    requireAutocommit();
    const key = digest(review);
    const r = db
      .prepare("SELECT * FROM inbox_v1 WHERE scope=? AND review=?")
      .get(scope, key) as State | undefined;
    if (!r) return null;
    const at = now();
    if (at >= r.expires || !authorized(review)) {
      revoke(review);
      return null;
    }
    if (r.cursor === null || at < r.due || !r.remaining || !r.budget)
      return null;
    const slot = advance(at, r.due, r.remaining, r.clock, r.zone);
    // Reserve all elapsed checks BEFORE reading. Even a killed process cannot
    // re-read in this slot. Only the newest reservation may finish.
    if (
      !db
        .prepare(
          `UPDATE inbox_v1 SET due=?,remaining=?
        WHERE scope=? AND review=? AND remaining=? AND cursor=?`,
        )
        .run(slot.due, slot.remaining, scope, key, r.remaining, r.cursor)
        .changes
    )
      return null;
    const last = !slot.remaining || slot.due >= r.expires;
    if (slot.skip) {
      if (last) revoke(review);
      return null;
    }
    const { ids, head } = await read(review, r);
    verifyAfterRead(review, r.expires);
    const seen = new Set<string>(JSON.parse(r.seen));
    const size = seen.size;
    for (const id of ids) seen.add(id);
    const match = seen.size > size;
    const budget = r.budget - Number(match);
    // Consume the cursor, IDs and notice budget together before returning a
    // literal. A revoked/replaced watch or a lost race can never emit.
    const committed =
      last || !budget
        ? db
            .prepare(
              `DELETE FROM inbox_v1 WHERE scope=? AND review=? AND remaining=?`,
            )
            .run(scope, key, slot.remaining)
        : db
            .prepare(
              `UPDATE inbox_v1 SET cursor=?,head=?,seen=?,budget=?
          WHERE scope=? AND review=? AND remaining=?`,
            )
            .run(
              r.cursor + ids.length,
              head,
              JSON.stringify([...seen]),
              budget,
              scope,
              key,
              slot.remaining,
            );
    return committed.changes && match ? notice : null;
  }

  return { prepare, start, check, revoke };
}
