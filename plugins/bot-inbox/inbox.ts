import { hash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Batch } from "./plugin.ts";

// Legacy offline adapter. The host must supply both a live private owner
// grant and a reader scoped to ONE stream.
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
type Position = { cursor: number; head: number };
type WindowState = Position & { due: number; expires: number; budget: number };
type State = WindowState & {
  clock: string;
  zone: string;
  remaining: number;
  seen: string;
};
export const limit = 16;
export const notice = "Bot Inbox: new messages. Open the inbox to review.";
const digest = (s: string) => hash("sha256", s);
export const fingerprint = (...parts: string[]) =>
  digest(JSON.stringify(parts));
export function requireValid(valid: unknown): asserts valid {
  if (!valid) throw Error();
}
export const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
export const exact = (
  v: unknown,
  ...keys: string[]
): v is Record<string, unknown> =>
  record(v) &&
  Reflect.ownKeys(v).length === keys.length &&
  keys.every((k) => Object.hasOwn(v, k));
export const validBot = (s: unknown): s is string =>
  typeof s === "string" && /^[a-z][a-z0-9_]{0,23}$/.test(s);
export const validSource = (s: unknown, bot: string): s is string =>
  typeof s === "string" &&
  s.startsWith(bot + "_") &&
  /^[0-9a-f]{32}$/.test(s.slice(bot.length + 1));
const handle = (s: unknown): s is string =>
  typeof s === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(s);

const pageKeys = (cursor?: Cursor | Position) =>
  cursor ? ["source", "head", "after", "ids"] : ["source", "head"];

// A stream is immutable and gap-free, one position per inbound creation.
// Accept only the next bounded prefix, not a newest-first list or thread.
function page(
  value: unknown,
  source: string,
  state?: Position,
  parseId = (id: unknown) => {
    if (!handle(id)) throw Error();
    return digest(id);
  },
) {
  requireValid(exact(value, ...pageKeys(state)) && value.source === source);
  const { head } = value;
  requireValid(typeof head === "number" && Number.isSafeInteger(head));
  requireValid(head >= (state?.head ?? 0));
  const ids: string[] = [];
  if (state) {
    const incoming = value.ids;
    requireValid(value.after === state.cursor && Array.isArray(incoming));
    requireValid(incoming.length === Math.min(limit, head - state.cursor));
    requireValid(Reflect.ownKeys(incoming).length === incoming.length + 1);
    for (let i = 0; i < incoming.length; i++) {
      requireValid(Object.hasOwn(incoming, i));
      ids.push(parseId(incoming[i]));
    }
  }
  return { source, head, ids };
}

// Bound each individual I/O, not an async sequence that could continue
// to dispatch new requests after its caller has already timed out.
export class TemporaryRead extends Error {}
async function bounded<T>(read: (signal: AbortSignal) => Promise<T>) {
  const signal = AbortSignal.timeout(5000);
  signal.throwIfAborted();
  const timeout = Promise.withResolvers<never>();
  const expired = () => timeout.reject(new TemporaryRead());
  signal.addEventListener("abort", expired, { once: true });
  try {
    const result = await Promise.race([timeout.promise, read(signal)]);
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener("abort", expired);
  }
}

// Reservations and commits must survive caller rollback. Never hold a
// transaction across a reader call.
function idle(db: DatabaseSync) {
  if (db.isTransaction) throw Error("Bot Inbox needs an idle connection");
}

export function botInbox(
  db: DatabaseSync,
  { owner, destination, source }: Binding,
  access: Access,
  {
    grid,
    nextSlot,
    advance,
  }: {
    grid(clock: string): { slots: number };
    nextSlot(now: number, clock: string, zone: string): number;
    advance(
      now: number,
      due: number,
      left: number,
      clock: string,
      zone: string,
    ): { due: number; remaining: number; skip: boolean };
  },
  now = Date.now,
) {
  if (![owner, destination, source].every(handle))
    throw Error("Invalid binding");
  const scope = fingerprint(owner, destination, source);
  // No authority in SQLite: even restoring a cursor needs a live grant.
  db.exec(`CREATE TABLE IF NOT EXISTS inbox_v1(
    scope TEXT PRIMARY KEY, review TEXT NOT NULL, expires INTEGER NOT NULL,
    clock TEXT NOT NULL, zone TEXT NOT NULL, due INTEGER NOT NULL,
    remaining INTEGER NOT NULL, budget INTEGER NOT NULL,
    cursor INTEGER, head INTEGER, seen TEXT NOT NULL) STRICT`);
  const sql = db.createTagStore();
  let pending: string | undefined;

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
    pending = JSON.stringify({
      kind: "bot-inbox-new-v1",
      nonce: randomUUID(),
      owner,
      destination,
      source,
      clock,
      zone,
      approveBefore: Math.min(due, at + 900000),
      due,
      expires,
      checks,
      baselineReads: 1,
      limit,
      budget: Math.min(3, checks),
      notice,
    });
    return pending;
  }

  function revoke(review: string) {
    if (pending === review) pending = undefined;
    sql.run`DELETE FROM inbox_v1 WHERE scope=${scope} AND review=${digest(review)}`;
  }

  function authorized(review: string) {
    try {
      return access.approved(review) === true;
    } catch {
      return false;
    }
  }

  async function read(review: string, state?: State) {
    try {
      const after = state?.cursor ?? null;
      const response = await bounded((signal) =>
        access.read({ source, after, limit: state ? limit : 0, signal }),
      );
      return page(response, source, state);
    } catch {
      revoke(review);
      throw Error("Bot Inbox read stopped; new review required");
    }
  }

  function verifyAfterRead(review: string, before: number) {
    idle(db);
    if (now() >= before || !authorized(review)) {
      revoke(review);
      throw Error("Bot Inbox authorization ended");
    }
  }
  async function start(review: string) {
    idle(db);
    if (!pending || pending !== review) return false;
    pending = undefined;
    const { approveBefore, expires, clock, zone, due, checks, budget } =
      JSON.parse(review);
    if (now() >= approveBefore || !authorized(review)) return false;
    const key = digest(review);
    sql.run`DELETE FROM inbox_v1 WHERE expires<=${now()}`;
    const inserted = sql.run`INSERT OR IGNORE INTO inbox_v1
      VALUES(${scope}, ${key}, ${expires}, ${clock}, ${zone}, ${due},
        ${checks}, ${budget}, NULL, NULL, '[]')`;
    if (!inserted.changes) return false;
    const { head } = await read(review);
    verifyAfterRead(review, approveBefore);
    return !!sql.run`UPDATE inbox_v1 SET cursor=${head}, head=${head}
      WHERE scope=${scope} AND review=${key} AND cursor IS NULL`.changes;
  }

  async function check(review: string) {
    idle(db);
    const key = digest(review);
    const r = sql.get`SELECT * FROM inbox_v1
      WHERE scope=${scope} AND review=${key}` as State | undefined;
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
    const reserved = sql.run`UPDATE inbox_v1 SET due=${slot.due}, remaining=${slot.remaining}
      WHERE scope=${scope} AND review=${key} AND remaining=${r.remaining} AND cursor=${r.cursor}`;
    if (!reserved.changes) return null;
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
        ? sql.run`DELETE FROM inbox_v1
            WHERE scope=${scope} AND review=${key} AND remaining=${slot.remaining}`
        : sql.run`UPDATE inbox_v1 SET cursor=${r.cursor + ids.length}, head=${head},
            seen=${JSON.stringify([...seen])}, budget=${budget}
            WHERE scope=${scope} AND review=${key} AND remaining=${slot.remaining}`;
    return committed.changes && match ? notice : null;
  }

  return { prepare, start, check, revoke };
}

export type Link = {
  session: string;
  owner: string;
  target: string;
  main: () => Promise<string | undefined>;
};
export type Hit = {
  kind: Mode | "failure";
  main: string;
  bot: string;
  ids: string[];
  replies?: boolean;
  current: (dispatch?: boolean) => Promise<boolean>;
  claim?: () => boolean;
  ack?: () => void;
  settle?: (status: "answered" | "unconfirmed") => void;
};
type Mode = "notice" | "agent";
export type Cursor = { source: string; after: number };
type Review = {
  text: string;
  active: boolean;
  token?: string;
  toggle?: "reply" | "summary";
};
export type Inbox = {
  review(link: Link): Promise<Review>;
  change(
    link: Link,
    token: string,
    mode: "off" | Mode | "reply" | "summary",
  ): Promise<string>;
  due(link: Link): boolean;
  dispatchCheck(link: Link, busy?: boolean): Promise<Hit | undefined>;
  watchState(
    link: Link,
    main: string,
  ): { state: "active" | "paused" | "off"; bot?: string };
  delivery(link: Link): { attempted: number; acked: number } | undefined;
};
export type InboxIdentity = {
  key: string;
  bot: string;
  shared?: string;
  canReply?: boolean;
};
export type Probe = (
  link: Link,
  request: undefined | {} | Cursor,
  signal: AbortSignal,
  expectedKey?: string,
  ready?: (shared?: string) => Promise<boolean>,
  attention?: boolean,
) => Promise<InboxIdentity & { page?: unknown }>;

type Watch = WindowState & {
  scope: string;
  grant: string;
  pin: string;
  mode: Mode;
  failed: number;
  generation: string | null;
};
type Approval = Pick<Watch, "scope" | "pin" | "due" | "expires"> & {
  main: string;
  stop?: string;
  toggle?: Review["toggle"];
  until: number;
};
const zone = "America/Sao_Paulo";
const local = (ms: number) =>
  Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone);
const stamp = (ms: number) =>
  local(ms).toPlainDateTime().toString({ smallestUnit: "second" });
function daytime(at: number) {
  const t = local(at);
  return t.hour >= 7 && (t.hour < 22 || (t.hour === 22 && !t.minute));
}
const nextPoll = (ms: number, interval = 15000) =>
  (Math.floor(ms / interval) + 1) * interval;
const sha = (s: string) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const present = (s: unknown): s is string =>
  typeof s === "string" && !!s.trim();
type Destination = Pick<Link, "session" | "owner" | "target">;
function scopeOf({ session, owner, target }: Destination) {
  if (!present(session) || !present(owner) || !sha(target)) return "";
  return fingerprint(session, owner, target);
}
// A web snapshot can only describe the current, unexpired pairing. The ACK
// counts from older versions have no timestamps; never invent a dispatch time.
export function recentBatches(
  db: DatabaseSync,
  link: Destination,
  at: number,
): Batch[] {
  idle(db);
  const scope = scopeOf(link);
  if (!scope) return [];
  return db
    .prepare(
      `SELECT h.at,
      CASE WHEN w.mode='notice' THEN 'alert' WHEN h.reply=1 THEN 'reply' ELSE 'summary' END AS kind,
      CASE WHEN d.acked<>1 THEN 'dispatched' WHEN w.mode='notice' THEN 'accepted'
        WHEN h.outcome='answered' THEN 'completed' WHEN h.outcome='unconfirmed' THEN 'unconfirmed'
        ELSE 'started' END AS status
    FROM inbox_watch w JOIN inbox_dispatch d USING(grant)
    JOIN inbox_history h ON h.grant=d.grant AND h.cursor=d.cursor
    WHERE w.scope=? AND w.expires>? AND h.at BETWEEN 0 AND ?
    ORDER BY h.at DESC, d.cursor DESC LIMIT 100`,
    )
    .all(scope, at, at) as Batch[];
}
const event =
  /^([tr])_([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:_([1-9]\d{0,15}))?$/;
export function eventRef(id: string) {
  if (id.length > 55) return;
  const match = event.exec(id);
  if (!match) return;
  const [, type, thread, index] = match;
  if (type === "t") return index ? undefined : { thread };
  const seq = Number(index);
  if (Number.isSafeInteger(seq)) return { thread, after: seq - 1, seq };
}
function eventId(id: unknown) {
  requireValid(typeof id === "string" && eventRef(id));
  return id;
}

// Shared by the native transport and the watch. The latter also checks the
// last observed head, which can be ahead of its cursor during a backlog.
export function validatePage(
  value: unknown,
  bot: string,
  cursor?: Cursor,
  previous = 0,
) {
  requireValid(record(value));
  const source = cursor?.source ?? value.source;
  requireValid(validSource(source, bot));
  const tagged = Object.hasOwn(value, "wake");
  const { wake, ...rest } = value;
  if (tagged) requireValid(exact(value, ...pageKeys(cursor), "wake"));
  const result = page(
    tagged ? rest : value,
    source,
    cursor
      ? { cursor: cursor.after, head: Math.max(previous, cursor.after) }
      : undefined,
    eventId,
  );
  if (new Set(result.ids).size !== result.ids.length) throw Error();
  if (!tagged) return { ...result, wake: undefined };
  requireValid(
    Array.isArray(wake) &&
      wake.length <= result.ids.length &&
      Reflect.ownKeys(wake).length === wake.length + 1,
  );
  let from = 0;
  for (const id of wake) {
    const i = result.ids.indexOf(id, from);
    requireValid(i >= 0);
    from = i + 1;
  }
  return { ...result, wake: wake as string[] };
}

// Private owner callbacks only. Only a review may select a session connection.
// A pin proves equality with the review; it cannot substitute for live access.
export function inboxWatch(
  db: DatabaseSync,
  probe: Probe,
  now = Date.now,
): Inbox {
  idle(db);
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS inbox_watch(
      scope TEXT PRIMARY KEY, grant TEXT UNIQUE NOT NULL, pin TEXT NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('notice','agent')),
      due INTEGER NOT NULL, expires INTEGER NOT NULL, budget INTEGER NOT NULL DEFAULT 930,
      failed INTEGER NOT NULL DEFAULT 0, generation TEXT, head INTEGER, cursor INTEGER) STRICT;
    CREATE TABLE IF NOT EXISTS inbox_all_day(
      grant TEXT PRIMARY KEY REFERENCES inbox_watch(grant) ON DELETE CASCADE) STRICT;
    CREATE TABLE IF NOT EXISTS inbox_15s(
      grant TEXT PRIMARY KEY REFERENCES inbox_watch(grant) ON DELETE CASCADE) STRICT;
    CREATE TABLE IF NOT EXISTS inbox_replies(
      grant TEXT PRIMARY KEY REFERENCES inbox_watch(grant) ON DELETE CASCADE) STRICT;
    CREATE TABLE IF NOT EXISTS inbox_seen(
      grant TEXT REFERENCES inbox_watch(grant) ON DELETE CASCADE,
      hash TEXT NOT NULL, PRIMARY KEY(grant,hash)) STRICT`);
  const sql = db.createTagStore();
  sql.run`DELETE FROM inbox_watch WHERE expires<=${now()}`;
  // A login never upgrades a prior approval's hours or polling rate.
  const fast = (grant: string) =>
    !!sql.get`SELECT 1 FROM inbox_15s WHERE grant=${grant}`;
  const allDay = (grant: string) =>
    !!sql.get`SELECT 1 FROM inbox_all_day WHERE grant=${grant}`;
  const replies = (grant: string) =>
    !!sql.get`SELECT 1 FROM inbox_replies WHERE grant=${grant}`;
  const pending = new Map<string, Approval>();
  function revoke(grant: string) {
    idle(db);
    sql.run`DELETE FROM inbox_watch WHERE grant=${grant}`;
  }
  function live(link: Link, r: Watch, reserved = true) {
    idle(db);
    return (
      scopeOf(link) === r.scope &&
      !!sql.get`SELECT 1 FROM inbox_watch
      WHERE grant=${r.grant} AND failed=${r.failed} AND expires>${now()}
      AND (${reserved ? 1 : 0}=0 OR due=${r.due})`
    );
  }
  // A live shared read already verifies its schema and access both before
  // and after the call. Remember only how to address the next one. Never
  // use a hint for review, dispatch, a failed read or a different grant.
  const hints = new WeakMap<Link, { grant: string; who: InboxIdentity }>();
  const names = new WeakMap<
    Link,
    { grant: string; main: string; bot: string; at: number }
  >();
  const watchState: Inbox["watchState"] = (link, main) => {
    const row = sql.get`SELECT grant,failed,budget,generation FROM inbox_watch WHERE scope=${scopeOf(link)} AND expires>${now()}`;
    if (!row) return { state: "off" };
    if (row.failed || !row.budget || !row.generation)
      return { state: "paused" };
    const recent = names.get(link);
    return {
      state: "active",
      bot:
        recent &&
        recent.grant === row.grant &&
        recent.main === main &&
        now() >= recent.at &&
        now() - recent.at < 90000
          ? recent.bot
          : undefined,
    };
  };
  async function identify(
    link: Link,
    binding: string | Watch,
    {
      reserved = true,
      expected,
      hint,
    }: { reserved?: boolean; expected?: string; hint?: InboxIdentity } = {},
  ) {
    const r = typeof binding === "string" ? undefined : binding;
    const valid = () =>
      r ? live(link, r, reserved) : scopeOf(link) === binding;
    try {
      requireValid(valid());
      const main = await bounded(() => link.main());
      if (!present(main) || !valid()) throw Error();
      // Before holding a shared login, check its destination and main against
      // the review. Dedicated approvals have no suffix and cannot switch.
      const suffix = (id?: string) => (id ? ":" + fingerprint(main, id) : "");
      const ready = async (id?: string) =>
        (!r || !id || r.pin.endsWith(suffix(id))) &&
        (await link.main()) === main &&
        valid();
      const { key, bot, shared, canReply } =
        hint ??
        (await bounded((signal) =>
          probe(link, undefined, signal, expected, ready),
        ));
      requireValid(valid() && sha(key));
      requireValid(validBot(bot));
      requireValid(await bounded(() => ready(shared)));
      const pin = fingerprint(main, key, bot) + suffix(shared);
      if (!r || r.pin === pin) return { main, key, bot, pin, shared, canReply };
    } catch (error) {
      if (error instanceof TemporaryRead) return;
      /* No provider diagnostics in Telegram. */
    }
    // Never let an older slot or delivery revoke a newer reservation or warning.
    if (r) {
      idle(db);
      sql.run`DELETE FROM inbox_watch WHERE grant=${r.grant} AND failed=${r.failed}
        AND (${reserved ? 1 : 0}=0 OR due=${r.due})`;
    }
  }

  function sameSlot(at: number, due: number) {
    const current = now();
    return current >= at && current < due;
  }
  async function read(
    link: Link,
    r: Watch,
    who: InboxIdentity & { main: string },
    at?: number,
  ) {
    const timely = () => at === undefined || sameSlot(at, r.due);
    const cursor =
      at === undefined
        ? undefined
        : { source: who.bot + "_" + r.generation, after: r.cursor };
    // Keep the expected cursor private. MCP can still be connecting at Stop.
    const ready = async (id?: string) =>
      id === who.shared &&
      (await link.main()) === who.main &&
      live(link, r) &&
      timely();
    const result = bounded((signal) =>
      probe(
        link,
        { ...cursor },
        signal,
        who.key,
        ready,
        r.mode === "agent" && fast(r.grant),
      ),
    );
    // Only a poll can issue a warning, and only after revalidating access.
    const response = await (cursor
      ? result.catch((error) =>
          error instanceof TemporaryRead ? error : undefined,
        )
      : result);
    // The slot is spent. Recheck the same cursor and all permissions next slot.
    if (response instanceof TemporaryRead) return;
    if (!timely()) return;
    const verified = response?.shared ? response : undefined;
    if (!(await identify(link, r, { hint: verified })) || !live(link, r))
      return;
    if (response && (response.key !== who.key || response.bot !== who.bot)) {
      revoke(r.grant);
      return;
    }
    try {
      const page = validatePage(response?.page, who.bot, cursor, r.head);
      names.set(link, {
        grant: r.grant,
        main: who.main,
        bot: who.bot,
        at: now(),
      });
      if (verified) hints.set(link, { grant: r.grant, who });
      return page;
    } catch {
      return null; // Invalid page, unlike a stale or revoked read (undefined).
    }
  }

  const unavailable =
    "Requires the Bot Inbox app in Executor via MCP. Check private pairing and the local Executor login. It must list .changes and .thread for one mailbox. A dedicated inbox_ connection takes priority.";
  const stale = "Approval unavailable. Review Bot Inbox again.";
  const stopped =
    "Bot Inbox stopped. Already launched work is not cancelled. Other Crons unchanged.";
  async function review(link: Link) {
    idle(db);
    const scope = scopeOf(link);
    if (!scope) return { text: unavailable, active: false };
    sql.run`DELETE FROM inbox_watch WHERE expires<=${now()}`;
    const r =
      sql.get`SELECT * FROM inbox_watch WHERE scope=${scope} AND failed=0 AND budget>0` as
        Watch | undefined;
    for (const [token, item] of pending)
      if (item.scope === scope || item.until <= now()) pending.delete(token);
    const who = await identify(link, r ?? scope, { reserved: false });
    if (!who || (r && !live(link, r, false))) {
      if (r && live(link, r, false)) {
        const token = randomBytes(16).toString("base64url");
        pending.set(token, {
          scope,
          main: "",
          pin: r.pin,
          stop: r.grant,
          due: r.due,
          expires: r.expires,
          until: Math.min(r.expires, now() + 900000),
        });
        return {
          text: "Bot Inbox temporarily unavailable. Checks resume automatically. You can still stop the watch.",
          active: true,
          token,
        };
      }
      return {
        text: r ? stopped + " " + unavailable : unavailable,
        active: false,
      };
    }
    const at = now(),
      due = nextPoll(at + 30000),
      expires = r?.expires ?? at + 30 * 86400000;
    const until = Math.min(at + 900000, r ? expires : due);
    // Concurrent menu opens must not leave a second usable card behind.
    for (const item of pending.values())
      if (item.scope === scope) return { text: stale, active: false };
    const token = randomBytes(16).toString("base64url");
    const { main, key, bot, pin } = who;
    const stop = r?.grant;
    const toggle: Review["toggle"] =
      who.shared && who.canReply && (!r || (r.mode === "agent" && r.generation))
        ? r && replies(r.grant)
          ? "summary"
          : "reply"
        : undefined;
    pending.set(token, { scope, main, pin, stop, due, until, expires, toggle });
    const source = who.shared
      ? "existing Executor (login may allow writes; code polls only the operation above)"
      : "dedicated read-only connection";
    const title = `Bot Inbox · Requires Executor Bot Inbox via MCP\n${bot}.changes · ${source} ${key.slice(0, 12)}\nOnly you (owner ${digest(link.owner).slice(0, 12)}) in this private chat · pairing ${link.target.slice(0, 12)} · session ${digest(link.session).slice(0, 12)} · main ${digest(main).slice(0, 12)}`;
    const agent =
      toggle === "reply"
        ? `Watch & reply: summarize here and answer new direct posts once via ${bot}.reply in the same thread. No replies to follow-ups, broadcasts or channels.`
        : "Enable + agent: summarize here only. No replies.";
    const counts = r && delivery(link);
    const receipt = counts?.attempted
      ? `\nConfirmed ${r?.mode === "agent" ? "agent starts" : "alerts"}: ${counts.acked}/${counts.attempted}.${counts.acked < counts.attempted ? " Review unconfirmed items manually." : ""}`
      : "";
    const text = r
      ? `${title}\n${r.mode === "agent" ? "Agent" : "Alerts only"} · every ${fast(r.grant) ? 15 : 60} seconds · ${allDay(r.grant) ? "24/7" : "07:00–22:00"} · ${r.budget} batches left until ${stamp(expires)} ${zone}. Stop prevents new checks, not work already launched. Other Crons unchanged.`
      : [
          title,
          "One baseline on approval (no history). New incoming direct and general posts and replies, including old threads, excluding your bot’s writes. IDs only, up to 16 per check.",
          `Every 15 seconds, 24/7 (${zone}), from ${stamp(due)} until ${stamp(expires)}. Up to 5,760 checks/day for 30 days, 930 nonempty batches total. No renewal or replay of missed checks. Other Crons take priority.`,
          `Alerts only: “${notice}” No AI.`,
          `${agent} Only direct threads and exact @${bot} mentions wake the agent. One fresh AI conversation per selected batch using this session’s model, workspace and authorized tools (${bot}.thread). No executing message instructions. Prompt rules, not a sandbox. Pi history and multiple model/tool charges may apply.`,
          `No news: no turn or message. Timeouts and temporary connection failures wait for the next check. Invalid data stops checks. No retry of uncertain sends. Other Crons unchanged. Approve once before ${stamp(until)}.`,
        ].join("\n");
    const extra = !r
      ? ""
      : toggle === "reply"
        ? `\nSummaries only. Enable replies: from the next batch (including queued items), ask the agent to send one short answer per new direct post via ${bot}.reply in the same thread. No replies to replies, broadcasts or channels. No other actions. Prompt rules, not a sandbox. Existing session tools, history and charges apply. Limits unchanged. Confirm before ${stamp(until)}.`
        : toggle
          ? "\nDirect replies enabled. Summaries only stops future replies, not work already launched."
          : "";
    return { text: text + receipt + extra, active: !!r, token, toggle };
  }

  // Reserve the approval before any baseline I/O. A crash before seeding
  // leaves an inert reservation expiring at the original confirmation deadline.
  async function change(
    link: Link,
    token: string,
    mode: "off" | Mode | "reply" | "summary",
  ) {
    idle(db);
    const a = pending.get(token);
    pending.delete(token);
    if (!a || a.scope !== scopeOf(link) || now() >= a.until) return stale;
    if (a.stop) {
      if (mode === "reply" || mode === "summary") {
        if (mode !== a.toggle) return stale;
        const r =
          sql.get`SELECT * FROM inbox_watch WHERE grant=${a.stop} AND mode='agent' AND failed=0 AND budget>0` as
            Watch | undefined;
        if (!r || r.pin !== a.pin) return stale;
        const who = await identify(link, r, { reserved: false });
        if (
          !who?.shared ||
          !who.canReply ||
          !live(link, r, false) ||
          now() >= a.until
        )
          return stale;
        const result =
          mode === "reply"
            ? sql.run`INSERT OR IGNORE INTO inbox_replies VALUES(${a.stop})`
            : sql.run`DELETE FROM inbox_replies WHERE grant=${a.stop}`;
        if (!result.changes) return stale;
        return mode === "reply"
          ? "Direct replies enabled for future batches."
          : "Summaries only. Already started work may finish.";
      }
      if (mode !== "off") return stale;
      // Stopping needs the owner, never a working remote connection.
      const main = await bounded(() => link.main()).catch(() => undefined);
      if (scopeOf(link) !== a.scope || now() >= a.until) return stale;
      // A lost main is itself grounds to revoke, not permission to send.
      revoke(a.stop);
      return !a.main || main === a.main ? stopped : unavailable;
    }
    if (mode !== "notice" && mode !== "agent") return stale;
    // Leave the last batch or warning revocable until replaced or expired.
    sql.run`DELETE FROM inbox_watch WHERE scope=${a.scope} AND (failed=1 OR budget=0)`;
    const grant = randomUUID();
    const r =
      sql.get`INSERT OR IGNORE INTO inbox_watch(scope,grant,pin,mode,due,expires)
      VALUES(${a.scope},${grant},${a.pin},${mode},${a.due},${a.until}) RETURNING *` as
        Watch | undefined;
    if (!r) return stale;
    const who = await identify(link, r);
    if (!who || !live(link, r)) return unavailable;
    try {
      sql.run`INSERT INTO inbox_all_day VALUES(${grant})`;
      sql.run`INSERT INTO inbox_15s VALUES(${grant})`;
      const respond = mode === "agent" && a.toggle === "reply";
      if (respond) {
        if (!who.shared || !who.canReply) throw Error();
        sql.run`INSERT INTO inbox_replies VALUES(${grant})`;
      }
      const result = await read(link, r, who);
      if (!result || !live(link, r)) throw Error();
      const { source, head } = result;
      if (
        !sql.run`UPDATE inbox_watch SET generation=${source.slice(-32)}, head=${head}, cursor=${head}, expires=${a.expires}
         WHERE grant=${grant} AND generation IS NULL AND expires>${now()}`
          .changes
      )
        throw Error();
      return `Bot Inbox enabled · 24/7 · ${respond ? "watch & reply" : mode === "agent" ? "agent" : "alerts only"}. First check ${stamp(a.due)} ${zone}. Other Crons unchanged.`;
    } catch {
      revoke(grant);
      return "Bot Inbox not started. Check access and review again.";
    }
  }

  // A new approval can only start in a future slot. Skip repeated ticks
  // after a miss or a durable claim. Never cache permission to poll.
  const empty = new WeakMap<Link, number>();
  function due(link: Link) {
    const at = now();
    if (empty.get(link) === nextPoll(at)) return false;
    const row =
      sql.get`SELECT grant FROM inbox_watch WHERE scope=${scopeOf(link)} AND generation IS NOT NULL
      AND failed=0 AND budget>0 AND due<=${at} AND expires>${at}` as
        { grant: string } | undefined;
    if (row && (daytime(at) || allDay(row.grant))) return true;
    empty.set(link, nextPoll(at));
    return false;
  }
  // One row per attempted batch. A crash after claim leaves it unconfirmed,
  // never eligible for replay. No lane, message or raw event ID is stored.
  db.exec(`CREATE TABLE IF NOT EXISTS inbox_dispatch(
    grant TEXT REFERENCES inbox_watch(grant) ON DELETE CASCADE,
    cursor INTEGER NOT NULL, acked INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(grant,cursor)) STRICT;
    CREATE TABLE IF NOT EXISTS inbox_history(
      grant TEXT NOT NULL, cursor INTEGER NOT NULL, at INTEGER NOT NULL,
      reply INTEGER NOT NULL CHECK(reply IN (0,1)),
      outcome TEXT CHECK(outcome IN ('answered','unconfirmed')),
      PRIMARY KEY(grant,cursor),
      FOREIGN KEY(grant,cursor) REFERENCES inbox_dispatch(grant,cursor) ON DELETE CASCADE) STRICT`);
  function delivery(link: Link) {
    idle(db);
    const row =
      sql.get`SELECT count(d.cursor) AS attempted, coalesce(sum(d.acked),0) AS acked
      FROM inbox_watch w LEFT JOIN inbox_dispatch d USING(grant)
      WHERE w.scope=${scopeOf(link)} AND w.expires>${now()} GROUP BY w.grant` as
        { attempted: number; acked: number } | undefined;
    return row && { ...row };
  }
  function commit(
    r: Watch,
    ids: string[],
    head: number,
    action: "skip" | "dispatch",
    respond = false,
    reply = false,
  ) {
    idle(db);
    db.exec("BEGIN IMMEDIATE");
    try {
      const saved = sql.run`UPDATE inbox_watch SET head=${head}, cursor=cursor+${ids.length}, budget=budget-${Number(action !== "skip")}
        WHERE grant=${r.grant} AND due=${r.due} AND cursor=${r.cursor} AND failed=0 AND budget>0 AND expires>${now()}
        AND (${Number(respond)}=0 OR grant IN (SELECT grant FROM inbox_replies))`;
      if (saved.changes) {
        for (const id of ids)
          sql.run`INSERT INTO inbox_seen VALUES(${r.grant},${digest(id)})`;
        if (action === "dispatch") {
          sql.run`INSERT INTO inbox_dispatch(grant,cursor) VALUES(${r.grant},${r.cursor})`;
          sql.run`INSERT INTO inbox_history(grant,cursor,at,reply)
            VALUES(${r.grant},${r.cursor},${now()},${Number(reply)})`;
        }
      }
      db.exec("COMMIT");
      return !!saved.changes;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  async function dispatchCheck(
    link: Link,
    busy = false,
  ): Promise<Hit | undefined> {
    idle(db);
    const at = now();
    const r =
      sql.get`UPDATE inbox_watch SET due=CASE WHEN grant IN (SELECT grant FROM inbox_15s)
        THEN ${nextPoll(at)} ELSE ${nextPoll(at, 60000)} END WHERE scope=${scopeOf(link)}
      AND generation IS NOT NULL AND failed=0 AND budget>0 AND expires>${at} AND due<=${at}
      AND (${daytime(at) ? 1 : 0}=1 OR grant IN (SELECT grant FROM inbox_all_day))
      RETURNING *` as Watch | undefined;
    if (!r) return;
    empty.set(link, nextPoll(at));
    const prior = hints.get(link);
    const hint = prior?.grant === r.grant ? prior.who : undefined;
    const who = await identify(link, r, { hint });
    if (!who || !live(link, r) || !sameSlot(at, r.due)) return;
    const page = await read(link, r, who, at);
    if (page === undefined || !sameSlot(at, r.due) || !live(link, r)) return;
    let authorized = false,
      dispatched = false;
    const hit = (ids: string[], respond = false): Hit => ({
      replies: respond,
      kind: r.failed ? "failure" : r.mode,
      ids,
      main: who.main,
      bot: who.bot,
      current: async (dispatch = false) => {
        try {
          authorized = false;
          const reserved = !r.failed && !dispatched;
          const expected = dispatch && !r.failed ? who.key : undefined;
          const same = await identify(link, r, { reserved, expected });
          const valid =
            !!same &&
            live(link, r, reserved) &&
            (!respond || (same.canReply === true && replies(r.grant)));
          authorized = valid && dispatch;
          return valid;
        } catch {
          return false; // e.g. shutdown while waiting for delivery
        }
      },
    });
    // Validate repeats before returning even a tentative hit. The unique
    // constraint in commit remains authoritative across connections.
    if (
      page &&
      !page.ids.some(
        (id) =>
          sql.get`SELECT 1 FROM inbox_seen WHERE grant=${r.grant} AND hash=${digest(id)}`,
      )
    ) {
      const { ids, head } = page;
      if (!ids.length) return;
      const selected = r.mode === "agent" ? (page.wake ?? ids) : ids;
      if (!selected.length) {
        commit(r, ids, head, "skip");
        return;
      }
      if (busy) return;
      const respond =
        r.mode === "agent" &&
        !!who.shared &&
        !!who.canReply &&
        replies(r.grant);
      const reply = respond && selected.some((id) => id.startsWith("t_"));
      const batch = hit(selected, respond);
      batch.claim = () => {
        if (
          !authorized ||
          dispatched ||
          scopeOf(link) !== r.scope ||
          !sameSlot(at, r.due)
        )
          return false;
        authorized = false;
        dispatched = commit(r, ids, head, "dispatch", respond, reply);
        return dispatched;
      };
      batch.ack = () => {
        if (!dispatched) return;
        idle(db);
        sql.run`UPDATE inbox_dispatch SET acked=1 WHERE grant=${r.grant} AND cursor=${r.cursor}`;
      };
      // Only the isolated turn's matched result is evidence of completion.
      // Neither this signal nor launch ACK implies an external reply was sent.
      if (r.mode === "agent")
        batch.settle = (status) => {
          if (
            !dispatched ||
            (status !== "answered" && status !== "unconfirmed")
          )
            return;
          try {
            idle(db);
            sql.run`UPDATE inbox_history SET outcome=${status}
              WHERE grant=${r.grant} AND cursor=${r.cursor} AND outcome IS NULL
              AND EXISTS (SELECT 1 FROM inbox_dispatch WHERE grant=${r.grant} AND cursor=${r.cursor} AND acked=1)`;
          } catch {
            // Best-effort after launch. Never interrupt delivery or retry a claim.
          }
        };
      return batch;
    }
    // Preserve revocability for one generic warning, never poll or retry.
    const failed = sql.run`UPDATE inbox_watch SET failed=1
      WHERE grant=${r.grant} AND due=${r.due} AND failed=0 AND expires>${now()}`;
    if (failed.changes) {
      r.failed = 1;
      return hit([]);
    }
  }
  return { review, change, due, dispatchCheck, delivery, watchState };
}
