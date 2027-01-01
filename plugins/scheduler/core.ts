import type { Static } from "@earendil-works/pi-roam/v1";
import type { args, Entry } from "./contract.ts";
import { history } from "./history.ts";
import { deliveryGate, predicate, watchScope, watchText } from "./delivery.ts";
import { grid, nextSlot, advance } from "./window.ts";
import { DatabaseSync } from "node:sqlite";
import { channel } from "node:diagnostics_channel";

const help =
  "Ask me in chat to set a reminder. Open /menu → Tools → Crons to manage it.";
const defaultZone = "America/Sao_Paulo";
const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const milliseconds: Record<string, number> = {
  m: 60000,
  h: 3600000,
  d: 86400000,
};
export type Row = {
  id: number;
  body: string;
  due: number;
  mode: string;
  clock: string;
  zone: string;
  paused: number;
  remaining?: number | null;
  target?: string | null;
  revision?: number;
  budget?: number;
  expires?: number;
};
export function next(now: number, mode: string, clock: string, zone: string) {
  if (mode === "window") return nextSlot(now, clock, zone);
  const start = Temporal.Instant.fromEpochMilliseconds(now)
    .toZonedDateTimeISO(zone)
    .toPlainDate();
  const time = Temporal.PlainTime.from(clock);
  const weekday = days.indexOf(mode) + 1;
  for (let i = 0; i <= 7; i++) {
    const day = start.add({ days: i });
    if (mode === "uteis" && day.dayOfWeek > 5) continue;
    if (weekday && day.dayOfWeek !== weekday) continue;
    const at = day.toZonedDateTime({
      timeZone: zone,
      plainTime: time,
    }).epochMilliseconds;
    if (at > now) return at;
  }
  throw Error("No next occurrence");
}
function stamp(ms: number, zone: string) {
  const local = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(ms);
  return `${local} ${zone}`;
}
export function openAgenda(
  file: string,
  access?: (session: string) => Promise<boolean>,
) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS reminders(id INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT,body TEXT,due INTEGER,mode TEXT,clock TEXT,zone TEXT,paused INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS upcoming ON reminders(scope,paused,due);
    CREATE TABLE IF NOT EXISTS history(scope TEXT,id INTEGER,at INTEGER,status TEXT);
    CREATE TABLE IF NOT EXISTS reports(scope TEXT,main TEXT,at INTEGER,task INTEGER,lane TEXT,tag TEXT UNIQUE,digest TEXT,turn TEXT);
    CREATE INDEX IF NOT EXISTS reports_expiry ON reports(at);
    CREATE INDEX IF NOT EXISTS reports_recent ON reports(scope,main,at);
    CREATE TABLE IF NOT EXISTS receipts(scope TEXT,request INTEGER,answer TEXT,PRIMARY KEY(scope,request));`);
  // Keep AI prompts outside legacy reminder scopes, even on downgrade.
  const taskScope = (scope: string) => "task:" + scope;
  const columns = db.prepare("PRAGMA table_info(reminders)").all();
  for (const [name, type] of [
    ["remaining", "INTEGER"],
    ["target", "TEXT"],
    ["revision", "INTEGER DEFAULT 0"],
    ["budget", "INTEGER"],
    ["expires", "INTEGER"],
    ["approved", "INTEGER"],
  ])
    if (!columns.some((c) => c.name === name))
      db.exec("ALTER TABLE reminders ADD COLUMN " + name + " " + type);
  // SQLite binds each tagged expression as a parameter and reuses the statement.
  const sql = db.createTagStore();
  const claimWatch = deliveryGate(db, sql);
  const log = history(db, sql);
  function first(scope: string, now: number, isolatedOnly = false) {
    return sql.get`SELECT * FROM reminders WHERE scope=${scope} AND paused=0 AND due<=${now}
      AND (${isolatedOnly ? 0 : 1} OR target LIKE 'isolated:%') ORDER BY due,id LIMIT 1` as
      Row | undefined;
  }
  function heading(r: Row) {
    if (r.mode === predicate)
      return `#${r.id} · Delivery watch · ${r.remaining} checks · up to ${r.budget} AI turns · Daily ${r.clock} ${r.zone} · ${r.paused ? "Not active" : stamp(r.due, r.zone)}`;
    let schedule;
    if (r.mode === "window") schedule = `Daily ${r.clock} ${r.zone}`;
    else if (r.mode === "em") schedule = "Once";
    else if (r.mode === "diario") schedule = "Daily";
    else if (r.mode === "uteis") schedule = "Weekdays";
    else schedule = r.mode.toUpperCase();
    const paused = r.remaining && !r.revision ? "Approval required" : "Paused";
    const task = r.remaining ? `AI ×${r.remaining} · ` : "";
    return `#${r.id} · ${task}${schedule} · ${r.paused ? paused : stamp(r.due, r.zone)}`;
  }
  function describe(r: Row) {
    return heading(r) + "\n" + Array.from(r.body).slice(0, 90).join("");
  }
  function command(scope: string, text: string, now: number): string {
    const input = text
      .trim()
      .replace(/^\/agenda\b/, "")
      .trim();
    if (input === "historico") return manage(scope, { action: "history" }, now);
    if (input === "listar")
      return rowsFor(scope).map(describe).join("\n\n") || "No reminders.";
    const edit = /^(cancelar|pausar|retomar) #?(\d+)$/.exec(input);
    if (edit) {
      const [, verb, id] = edit;
      const action =
        verb === "cancelar" ? "delete" : verb === "pausar" ? "pause" : "resume";
      return manage(scope, { action, id: Number(id) }, now);
    }
    const once = /^em (\d{1,5}[mhd])\s+(.+)$/s.exec(input);
    if (once) {
      const [, when, text] = once;
      return manage(scope, { action: "create", text, when }, now);
    }
    const repeat =
      /^(diario|uteis) ((?:[01]\d|2[0-3]):[0-5]\d)(?: @([^\s]+))?\s+(.+)$/s.exec(
        input,
      );
    if (!repeat) return help;
    const [, cadence, time, zone, body] = repeat;
    const when = (cadence === "diario" ? "daily " : "weekdays ") + time;
    return manage(scope, { action: "create", text: body, when, zone }, now);
  }
  function rowsFor(scope: string) {
    const rows = sql.all`SELECT id,body,due,mode,clock,zone,paused,
      remaining,target,revision,budget,expires FROM reminders
      WHERE scope IN (${scope}, ${taskScope(scope)}, ${watchScope(scope)})
      ORDER BY due,id` as Row[];
    // Preserve byte-for-byte legacy approval snapshots.
    for (const row of rows)
      if (row.mode !== predicate) {
        delete row.budget;
        delete row.expires;
      }
    return rows;
  }
  function manage(
    scope: string,
    input: Static<typeof args>,
    now: number,
    receipt?: { id?: number },
  ) {
    const watch = input.action === "watch";
    const proposed = input.action === "propose" || watch;
    const action = proposed ? "create" : input.action;
    const { id, when, runs } = input;
    if (!proposed && runs !== undefined) return "Only proposals accept runs.";
    if (action === "history")
      return (
        sql.all`SELECT * FROM history WHERE scope=${scope} ORDER BY rowid DESC LIMIT 10`
          .map(
            (h) =>
              `#${h.id} · ${({ enviado: "sent", falha: "failed", incerto: "unknown" } as Record<string, string>)[String(h.status)] ?? h.status} · ${stamp(Number(h.at), defaultZone)}`,
          )
          .join("\n") || "No deliveries yet."
      );
    const rows = rowsFor(scope);
    if (action === "list")
      return rows.map(describe).join("\n") || "No reminders.";
    const old = rows.find((r) => r.id === id);
    if (action === "create") {
      if (id !== undefined || rows.length >= 16)
        return "Cannot create: omit id and keep at most 16 scheduled items.";
    } else {
      if (!old) return "Reminder not found.";
      if (action === "get") return heading(old) + "\n" + old.body;
      if (action === "delete") {
        sql.run`DELETE FROM reminders
          WHERE scope IN (${scope}, ${taskScope(scope)}, ${watchScope(scope)}) AND id=${old.id}`;
        return `Deleted #${old.id}.`;
      }
      if (action === "pause" || action === "resume") {
        if (old.remaining) {
          if (action === "resume")
            return "Review and enable this AI task in Tools → Crons.";
          const rowScope =
            old.mode === predicate ? watchScope(scope) : taskScope(scope);
          sql.run`UPDATE reminders SET paused=1, target=NULL, revision=revision+1
            WHERE scope=${rowScope} AND id=${old.id}`;
          return "Paused #" + old.id + ".";
        }
        if (old.mode === "em") return "One-time reminders cannot be paused.";
        // Repeating resume must not move a due but unclaimed occurrence.
        if (action === "resume" && !old.paused) return describe(old);
        old.paused = Number(action === "pause");
        if (!old.paused) old.due = next(now, old.mode, old.clock, old.zone);
        sql.run`UPDATE reminders SET paused=${old.paused}, due=${old.due}
          WHERE scope=${scope} AND id=${old.id}`;
        return describe(old);
      }
      if (action !== "update") return "Unsupported action.";
    }
    if (old?.remaining) return "Delete and propose a replacement for AI tasks.";
    if (
      watch &&
      (input.text !== undefined || rows.some((r) => r.mode === predicate))
    )
      return "Use one delivery watch per pairing, without text.";
    const body = watch ? watchText : (input.text ?? old?.body ?? "").trim();
    if (
      proposed &&
      /[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/u.test(body)
    )
      return "Remove control characters from the task.";
    if (!body || body.length > 1000) return "Provide 1–1000 characters.";
    let { mode = "em", clock = "", due = 0, zone = defaultZone, paused = 0 } =
      old ?? {};
    if (input.zone && !when) return "Provide a time with the zone.";
    zone = input.zone ?? zone;
    try {
      stamp(now, zone);
      if (when !== undefined) {
        const delay = /^([1-9]\d{0,5})(m|h|d)$/.exec(when);
        const repeat =
          /^(daily|weekdays|mon|tue|wed|thu|fri|sat|sun) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
            when,
          );
        mode = "em";
        clock = "";
        if (delay) due = now + Number(delay[1]) * milliseconds[delay[2]];
        else if (proposed && when.startsWith("daily ") && when.includes("/")) {
          mode = "window";
          clock = when.slice(6);
          due = nextSlot(now, clock, zone);
        } else if (repeat) {
          const [, cadence, time] = repeat;
          if (cadence === "daily") mode = "diario";
          else if (cadence === "weekdays") mode = "uteis";
          else mode = cadence;
          clock = time;
          due = next(now, mode, clock, zone);
        } else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when))
          due = Temporal.PlainDateTime.from(when).toZonedDateTime(zone, {
            disambiguation: "reject",
          }).epochMilliseconds;
        else return "Invalid time.";
        if (mode === "em") paused = 0;
      }
      if (!due || (!paused && due <= now) || due - now > 365 * 86400000)
        return "Choose a future time within 365 days.";
    } catch {
      return "Invalid time or zone.";
    }
    let key = id;
    if (proposed) {
      if (watch && mode !== "window")
        return "A delivery watch requires a daily window.";
      const count = runs ?? 1;
      const limit = watch
        ? Math.min(48, grid(clock).slots)
        : mode === "window"
          ? Math.min(930, 30 * grid(clock).slots)
          : 30;
      if (mode === "window" && runs === undefined)
        return "Specify the total number of runs for the entire window schedule.";
      if (
        !Number.isSafeInteger(count) ||
        count < 1 ||
        count > limit ||
        (mode === "em" && count !== 1)
      )
        return `Use 1–${limit} runs (one for a one-time task).`;
      if (watch) {
        const expires = now + 86400000;
        if (due >= expires) return "Choose a slot within 24 hours.";
        const result = sql.run`INSERT INTO reminders
          (scope,body,due,mode,clock,zone,paused,remaining,budget,expires)
          VALUES(${watchScope(scope)}, ${body}, ${due}, ${predicate}, ${clock}, ${zone},
            1, ${count}, ${Math.min(count, 3)}, ${expires})`;
        return `Pending delivery watch #${result.lastInsertRowid} · ${count} checks. Not active. Owner review required in Telegram /menu → Tools → Crons → Pending before the first slot.`;
      }
      const result = sql.run`INSERT INTO reminders(scope,body,due,mode,clock,zone,paused,remaining)
        VALUES(${taskScope(scope)}, ${body}, ${due}, ${mode}, ${clock}, ${zone}, 1, ${count})`;
      if (receipt) receipt.id = Number(result.lastInsertRowid);
      return `Pending AI task #${result.lastInsertRowid} · ${stamp(due, zone)} · ${count} run(s). Not active. Review and enable in Telegram /menu → Tools → Crons.`;
    }
    if (old)
      sql.run`UPDATE reminders SET body=${body}, due=${due}, mode=${mode}, clock=${clock},
        zone=${zone}, paused=${paused} WHERE scope=${scope} AND id=${old.id}`;
    else {
      const result = sql.run`INSERT INTO reminders(scope,body,due,mode,clock,zone)
        VALUES(${scope}, ${body}, ${due}, ${mode}, ${clock}, ${zone})`;
      key = Number(result.lastInsertRowid);
    }
    return (
      (old ? "Updated " : "Created ") +
      describe(rowsFor(scope).find((r) => r.id === key)!)
    );
  }
  function record(
    scope: string,
    id: number,
    now: number,
    status: string,
    kind: Entry["kind"],
  ) {
    const result = sql.run`INSERT INTO history VALUES(${scope}, ${id}, ${now}, ${status})`;
    log.track(Number(result.lastInsertRowid), id, now, kind);
    // Telegram tracks at most one AI turn per binding. Its ticket must
    // survive a burst of reminders, or finish() cannot confirm the report.
    sql.run`DELETE FROM history WHERE scope=${scope} AND rowid NOT IN (
      SELECT rowid FROM history WHERE scope=${scope}
      ORDER BY rowid = (SELECT max(rowid) FROM history
        WHERE scope=${scope} AND status IN ('claimed','diagnostic claimed')
        AND at BETWEEN ${now - 30 * 60_000} AND ${now}) DESC,
        rowid DESC LIMIT 50
    )`;
    return Number(result.lastInsertRowid);
  }
  function handle(q: any, now = Date.now()) {
    const scope = q.scope;
    // Capability probe is harmless with an older scheduler (it only returns a boolean).
    if (q.op === "due" && q.features === predicate) return predicate;
    if (q.op === "due" && q.features) return "isolated-v1";
    if (q.op === "clearReports")
      return sql.run`DELETE FROM reports WHERE scope=${scope}`.changes;
    if (q.op === "rows" && q.history === true) {
      const id = Number.isSafeInteger(q.id) ? q.id : null;
      return {
        events: sql.all`SELECT id,at,status FROM history
          WHERE scope=${scope} AND (${id} IS NULL OR id=${id}) ORDER BY rowid DESC LIMIT 50`,
      };
    }
    if (q.op === "rows") return rowsFor(scope);
    if (q.op === "manage") return manage(scope, q.input, now, q.receipt);
    if (q.op === "enableTask" || q.op === "rejectTask") {
      const r = rowsFor(scope).find((r) => r.id === q.id);
      if (
        !r?.remaining ||
        !r.paused ||
        !q.target ||
        JSON.stringify(r) !== q.snapshot
      )
        return false;
      if (r.mode === predicate) {
        if (
          q.op !== "enableTask" ||
          q.predicate !== predicate ||
          q.isolated !== true ||
          q.inline ||
          r.due <= now ||
          !r.expires ||
          r.expires <= r.due ||
          !r.budget
        )
          return false;
        return !!sql.run`UPDATE reminders
          SET target=${"isolated:" + q.target}, paused=0, approved=${now}
          WHERE scope=${watchScope(scope)} AND id=${q.id} AND paused=1`.changes;
      }
      if (q.predicate !== undefined) return false;
      if (q.op === "rejectTask")
        return !!sql.run`DELETE FROM reminders WHERE scope=${taskScope(scope)}
          AND id=${q.id} AND paused=1 AND target IS NULL`.changes;
      // Do not accept a legacy bridge's approval or run a window in the main chat.
      if (r.mode === "window" && (q.window !== true || q.isolated !== true))
        return false;
      if (r.due <= now && (r.mode === "em" || q.inline)) return false;
      const due = r.due > now ? r.due : next(now, r.mode, r.clock, r.zone);
      // Legacy targets are decimal conversation keys; never upgrade a previous approval.
      const target = q.isolated ? "isolated:" + q.target : q.target;
      return !!sql.run`UPDATE reminders SET target=${target}, paused=0, due=${due}
        WHERE scope=${taskScope(scope)} AND id=${q.id} AND paused=1`.changes;
    }
    const watches = q.predicate === predicate;
    if (q.op === "due")
      return (
        !!first(q.task ? taskScope(scope) : scope, now) ||
        !!(q.task && watches && first(watchScope(scope), now))
      );
    if (q.op === "finish") {
      const status = q.status ?? (q.ok ? "sent" : "failed");
      const result = sql.run`UPDATE history SET status=
        (CASE WHEN status LIKE 'diagnostic %' THEN 'diagnostic ' ELSE '' END)||${status}
        WHERE rowid=${q.ticket} AND scope=${scope}
        AND status NOT IN ('failed','delivery uncertain','diagnostic delivery uncertain')`;
      return result.changes;
    }
    db.exec("BEGIN IMMEDIATE");
    try {
      if (q.op === "command") {
        const old = sql.get`SELECT answer FROM receipts
          WHERE scope=${scope} AND request=${q.request}`;
        if (old) return old.answer;
        const answer = command(scope, q.text, now);
        // Retain only the last command receipt, not the message contents of old reminders.
        sql.run`DELETE FROM receipts WHERE scope=${scope}`;
        sql.run`INSERT INTO receipts VALUES(${scope}, ${q.request}, ${answer})`;
        return answer;
      }
      if (q.op === "report" || q.op === "context") {
        sql.run`DELETE FROM reports WHERE at<=${now - 86400000}`;
        if (q.op === "report") {
          const answered = sql.get`SELECT 1 FROM history WHERE rowid=${q.ticket}
            AND scope=${scope} AND id=${q.id} AND status='answered'`;
          if (!answered) return false;
          sql.run`INSERT OR IGNORE INTO reports(scope,main,at,task,lane,tag,digest)
            VALUES(${scope}, ${q.main}, ${now}, ${q.id}, ${q.lane}, ${q.tag}, ${q.digest})`;
          sql.run`DELETE FROM reports WHERE scope=${scope} AND main=${q.main} AND rowid NOT IN (
            SELECT rowid FROM reports WHERE scope=${scope} AND main=${q.main}
            ORDER BY at DESC,rowid DESC LIMIT 3
          )`;
          return true;
        }
        if (
          !q.turn ||
          !Number.isSafeInteger(q.since) ||
          !Number.isSafeInteger(q.at) ||
          q.at > now + 30000
        )
          return [];
        if (q.peek)
          return !!sql.get`SELECT 1 FROM reports WHERE scope=${scope} AND main=${q.main}
            AND (turn IS NULL OR turn=${q.turn}) AND at<${q.at} AND at>${q.since} LIMIT 1`;
        if (!q.check)
          sql.run`UPDATE reports SET turn=${q.turn} WHERE scope=${scope} AND main=${q.main}
            AND turn IS NULL AND at<${q.at} AND at>${q.since}`;
        return sql.all`SELECT task,lane,tag,digest,at FROM reports WHERE scope=${scope}
          AND main=${q.main} AND turn=${q.turn} AND at>${q.since} ORDER BY at,rowid`;
      }
      if (q.op === "claimTask") {
        const r = first(taskScope(scope), now, q.busy);
        if (!r) {
          if (!watches || q.isolation !== true) return null;
          const watch = first(watchScope(scope), now);
          if (!watch) return null;
          const claim = claimWatch(watch, q.target, now, (status) => {
            const kind =
              status === "diagnostic claimed" ? "diagnostic" : "watch";
            return record(scope, watch.id, now, status, kind);
          });
          return claim && log.observe(claim, scope);
        }
        if (!r.remaining || !r.target) return null;
        const isolated = r.target.startsWith("isolated:");
        if (isolated && !q.isolation) return null;
        const changed =
          r.target !== (isolated ? "isolated:" + q.target : q.target);
        const window =
          r.mode === "window" && !changed
            ? advance(now, r.due, r.remaining, r.clock, r.zone)
            : undefined;
        const skip = changed || (window?.skip ?? now - r.due > 3600000);
        if (changed)
          sql.run`UPDATE reminders SET paused=1, target=NULL, revision=revision+1 WHERE id=${r.id}`;
        else if (
          window?.remaining === 0 ||
          r.remaining === 1 ||
          r.mode === "em"
        )
          sql.run`DELETE FROM reminders WHERE id=${r.id}`;
        else {
          const due = window?.due ?? next(now, r.mode, r.clock, r.zone);
          sql.run`UPDATE reminders SET remaining=${window?.remaining ?? r.remaining - 1},
            due=${due} WHERE id=${r.id}`;
        }
        const ticket = record(
          scope,
          r.id,
          now,
          skip ? "skipped" : "claimed",
          isolated ? "isolated" : "main",
        );
        const claim = { ticket, id: r.id, prompt: r.body, skip, isolated };
        return skip ? claim : log.observe(claim, scope);
      }
      if (q.op !== "claim") throw Error("Unknown operation");
      const r = first(scope, now);
      if (!r) return null;
      if (r.mode === "em") sql.run`DELETE FROM reminders WHERE id=${r.id}`;
      else
        sql.run`UPDATE reminders SET due=${next(now, r.mode, r.clock, r.zone)} WHERE id=${r.id}`;
      const ticket = record(scope, r.id, now, "unknown", "reminder");
      return { ticket, text: `⏰ Reminder #${r.id}\n${r.body}` };
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    } finally {
      if (db.isTransaction) db.exec("COMMIT");
    }
  }
  const bus = channel("forge.scheduler.telegram.v1");
  const receive = (q: any) => {
    try {
      if (q.op === "due" && access) q.access = access;
      q.result = handle(q);
    } catch {
      console.warn("Scheduler: operation failed");
    }
  };
  bus.subscribe(receive);
  return {
    handle,
    recent: log.recent,
    close() {
      bus.unsubscribe(receive);
      db.close();
    },
  };
}
