import { deliveryGate, predicate, watchScope, watchText } from "./delivery.ts";
import { grid, nextSlot, advance } from "./window.ts";
import { DatabaseSync } from "node:sqlite";
import { channel } from "node:diagnostics_channel";

const help =
  "Ask me in chat to set a reminder. Open /menu → Tools → Crons to manage it.";
const defaultZone = "America/Sao_Paulo";
const days = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
type Repeat = string;
type Row = {
  id: number;
  scope: string;
  body: string;
  due: number;
  mode: Repeat | "em";
  clock: string;
  zone: string;
  paused: number;
  remaining?: number | null;
  target?: string | null;
  revision?: number;
  budget?: number;
  expires?: number;
};
export function next(now: number, mode: Repeat, clock: string, zone: string) {
  if (mode === "window") return nextSlot(now, clock, zone);
  const start =
    Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone);
  const time = Temporal.PlainTime.from(clock);
  for (let i = 0; i <= 7; i++) {
    const day = start.toPlainDate().add({ days: i });
    if (mode === "uteis" && day.dayOfWeek > 5) continue;
    if (days.includes(mode) && days[day.dayOfWeek - 1] !== mode) continue;
    const at = day.toZonedDateTime({
      timeZone: zone,
      plainTime: time,
    }).epochMilliseconds;
    if (at > now) return at;
  }
  throw Error("No next occurrence");
}
function stamp(ms: number, zone: string) {
  return (
    new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      dateStyle: "short",
      timeStyle: "short",
    }).format(ms) +
    " " +
    zone
  );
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
  const claimWatch = deliveryGate(db);
  function first(scope: string, now: number) {
    return db
      .prepare(
        "SELECT * FROM reminders WHERE scope=? AND paused=0 AND due<=? ORDER BY due,id LIMIT 1",
      )
      .get(scope, now) as Row | undefined;
  }
  function heading(r: Row) {
    if (r.mode === predicate)
      return `#${r.id} · Delivery watch · ${r.remaining} checks · up to ${r.budget} AI turns · Daily ${r.clock} ${r.zone} · ${r.paused ? "Not active" : stamp(r.due, r.zone)}`;
    return `#${r.id} · ${r.remaining ? "AI ×" + r.remaining + " · " : ""}${r.mode === "window" ? "Daily " + r.clock + " " + r.zone : r.mode === "em" ? "Once" : r.mode === "diario" ? "Daily" : r.mode === "uteis" ? "Weekdays" : r.mode.toUpperCase()} · ${r.paused ? (r.remaining && !r.revision ? "Approval required" : "Paused") : stamp(r.due, r.zone)}`;
  }
  function describe(r: Row) {
    return heading(r) + "\n" + Array.from(r.body).slice(0, 90).join("");
  }
  function command(scope: string, text: string, now: number): string {
    const input = text
      .trim()
      .replace(/^\/agenda\b/, "")
      .trim();
    if (input === "historico")
      return (
        db
          .prepare(
            "SELECT * FROM history WHERE scope=? ORDER BY rowid DESC LIMIT 10",
          )
          .all(scope)
          .map(
            (h) =>
              `#${h.id} · ${({ enviado: "sent", falha: "failed", incerto: "unknown" } as Record<string, string>)[String(h.status)] ?? h.status} · ${stamp(Number(h.at), defaultZone)}`,
          )
          .join("\n") || "No deliveries yet."
      );
    const rows = rowsFor(scope);
    if (input === "listar")
      return rows.map(describe).join("\n\n") || "No reminders.";
    const edit = /^(cancelar|pausar|retomar) #?(\d+)$/.exec(input);
    if (edit) {
      const r = rows.find((item) => item.id === Number(edit[2]));
      if (!r) return "Reminder not found.";
      if (edit[1] === "cancelar") {
        db.prepare("DELETE FROM reminders WHERE scope IN (?,?,?) AND id=?").run(
          scope,
          taskScope(scope),
          watchScope(scope),
          r.id,
        );
        return `Deleted #${r.id}.`;
      }
      if (r.remaining) {
        if (edit[1] !== "pausar")
          return "Review and enable this AI task in Tools → Crons.";
        db.prepare(
          "UPDATE reminders SET paused=1,target=NULL,revision=revision+1 WHERE scope=? AND id=?",
        ).run(
          r.mode === predicate ? watchScope(scope) : taskScope(scope),
          r.id,
        );
        return "Paused #" + r.id + ".";
      }
      if (r.mode === "em") return "One-time reminders cannot be paused.";
      // Repeating resume must not move a due but unclaimed occurrence.
      if (edit[1] === "retomar" && !r.paused) return describe(r);
      r.paused = Number(edit[1] === "pausar");
      if (!r.paused) r.due = next(now, r.mode, r.clock, r.zone);
      db.prepare(
        "UPDATE reminders SET paused=?,due=? WHERE scope=? AND id=?",
      ).run(r.paused, r.due, scope, r.id);
      return describe(r);
    }
    const once = /^em (\d{1,5})(m|h|d)\s+(.+)$/s.exec(input);
    const repeat =
      /^(diario|uteis) ([01]\d:[0-5]\d|2[0-3]:[0-5]\d)(?: @([^\s]+))?\s+(.+)$/s.exec(
        input,
      );
    if (once)
      return manage(
        scope,
        { action: "create", text: once[3], when: once[1] + once[2] },
        now,
      );
    if (repeat)
      return manage(
        scope,
        {
          action: "create",
          text: repeat[4],
          when: (repeat[1] === "diario" ? "daily " : "weekdays ") + repeat[2],
          zone: repeat[3],
        },
        now,
      );
    return help;
  }
  function rowsFor(scope: string) {
    const rows = db
      .prepare(
        "SELECT id,body,due,mode,clock,zone,paused,remaining,target,revision,budget,expires FROM reminders WHERE scope IN (?,?,?) ORDER BY due,id",
      )
      .all(scope, taskScope(scope), watchScope(scope)) as Row[];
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
    input: {
      action: string;
      id?: number;
      text?: string;
      when?: string;
      zone?: string;
      runs?: number;
    },
    now: number,
    receipt?: { id?: number },
  ) {
    const watch = input.action === "watch";
    const proposed = input.action === "propose" || watch;
    const action = proposed ? "create" : input.action,
      id = input.id;
    if (!proposed && input.runs !== undefined)
      return "Only proposals accept runs.";
    const rows = rowsFor(scope);
    if (action === "list")
      return rows.map(describe).join("\n") || "No reminders.";
    if (action === "history") return command(scope, "historico", now);
    const old = rows.find((r) => r.id === id);
    if (action !== "create" && !old) return "Reminder not found.";
    if (action === "get") return heading(old!) + "\n" + old!.body;
    if (action === "delete" || action === "pause" || action === "resume")
      return command(
        scope,
        { delete: "cancelar", pause: "pausar", resume: "retomar" }[action] +
          " " +
          id,
        now,
      );
    if (action !== "create" && action !== "update")
      return "Unsupported action.";
    if (action === "create" && (id !== undefined || rows.length >= 16))
      return "Cannot create: omit id and keep at most 16 scheduled items.";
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
    let { mode, clock, due, zone, paused } = old ?? {
      mode: "em",
      clock: "",
      due: 0,
      zone: defaultZone,
      paused: 0,
    };
    if (input.zone && !input.when) return "Provide a time with the zone.";
    zone = input.zone ?? zone;
    try {
      stamp(now, zone);
      if (input.when !== undefined) {
        const delay = /^([1-9]\d{0,5})(m|h|d)$/.exec(input.when);
        const repeat =
          /^(daily|weekdays|mon|tue|wed|thu|fri|sat|sun) ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
            input.when,
          );
        mode = "em";
        clock = "";
        if (delay)
          due =
            now +
            Number(delay[1]) *
              (delay[2] === "m"
                ? 60000
                : delay[2] === "h"
                  ? 3600000
                  : 86400000);
        else if (
          proposed &&
          input.when.startsWith("daily ") &&
          input.when.includes("/")
        ) {
          mode = "window";
          clock = input.when.slice(6);
          due = nextSlot(now, clock, zone);
        } else if (repeat) {
          mode =
            repeat[1] === "daily"
              ? "diario"
              : repeat[1] === "weekdays"
                ? "uteis"
                : repeat[1];
          clock = repeat[2];
          due = next(now, mode, clock, zone);
        } else if (/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input.when))
          due = Temporal.PlainDateTime.from(input.when).toZonedDateTime(zone, {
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
      const count = input.runs ?? 1;
      const limit = watch
        ? grid(clock).slots
        : mode === "window"
          ? Math.min(930, 30 * grid(clock).slots)
          : 30;
      if (mode === "window" && input.runs === undefined)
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
        const result = db
          .prepare(
            "INSERT INTO reminders(scope,body,due,mode,clock,zone,paused,remaining,budget,expires) VALUES(?,?,?,?,?,?,1,?,?,?)",
          )
          .run(
            watchScope(scope),
            body,
            due,
            predicate,
            clock,
            zone,
            count,
            Math.min(count, 3),
            expires,
          );
        return (
          "Pending delivery watch #" +
          result.lastInsertRowid +
          " · " +
          count +
          " checks. Not active. Owner review required in Telegram /menu → Tools → Crons → Pending before the first slot."
        );
      }
      const result = db
        .prepare(
          "INSERT INTO reminders(scope,body,due,mode,clock,zone,paused,remaining) VALUES(?,?,?,?,?,?,1,?)",
        )
        .run(taskScope(scope), body, due, mode, clock, zone, count);
      if (receipt) receipt.id = Number(result.lastInsertRowid);
      return (
        "Pending AI task #" +
        result.lastInsertRowid +
        " · " +
        stamp(due, zone) +
        " · " +
        count +
        " run(s). Not active. Review and enable in Telegram /menu → Tools → Crons."
      );
    }
    if (old)
      db.prepare(
        "UPDATE reminders SET body=?,due=?,mode=?,clock=?,zone=?,paused=? WHERE scope=? AND id=?",
      ).run(body, due, mode, clock, zone, paused, scope, old.id);
    else
      key = Number(
        db
          .prepare(
            "INSERT INTO reminders(scope,body,due,mode,clock,zone) VALUES(?,?,?,?,?,?)",
          )
          .run(scope, body, due, mode, clock, zone).lastInsertRowid,
      );
    return (
      (old ? "Updated " : "Created ") +
      describe(rowsFor(scope).find((r) => r.id === key)!)
    );
  }
  function record(scope: string, id: number, now: number, status: string) {
    const ticket = Number(
      db
        .prepare("INSERT INTO history VALUES(?,?,?,?)")
        .run(scope, id, now, status).lastInsertRowid,
    );
    // Telegram tracks at most one AI turn per binding. Its ticket must
    // survive a burst of reminders, or finish() cannot confirm the report.
    db.prepare(
      `DELETE FROM history WHERE scope=? AND rowid NOT IN (
        SELECT rowid FROM history WHERE scope=?
        ORDER BY rowid = (SELECT max(rowid) FROM history
          WHERE scope=? AND status IN ('claimed','diagnostic claimed') AND at BETWEEN ? AND ?) DESC,
          rowid DESC LIMIT 50
      )`,
    ).run(scope, scope, scope, now - 30 * 60_000, now);
    return ticket;
  }
  function handle(q: any, now = Date.now()) {
    const scope = q.scope;
    // Capability probe is harmless with an older scheduler (it only returns a boolean).
    if (q.op === "due" && q.features === predicate) return predicate;
    if (q.op === "due" && q.features) return "isolated-v1";
    if (q.op === "clearReports")
      return db.prepare("DELETE FROM reports WHERE scope=?").run(scope).changes;
    if (q.op === "rows" && q.history === true) {
      const id = Number.isSafeInteger(q.id) ? q.id : null;
      return {
        events: db
          .prepare(
            "SELECT id,at,status FROM history WHERE scope=? AND (? IS NULL OR id=?) ORDER BY rowid DESC LIMIT 50",
          )
          .all(scope, id, id),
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
        return !!db
          .prepare(
            "UPDATE reminders SET target=?,paused=0,approved=? WHERE scope=? AND id=? AND paused=1",
          )
          .run("isolated:" + q.target, now, watchScope(scope), q.id).changes;
      }
      if (q.predicate !== undefined) return false;
      if (q.op === "rejectTask")
        return !!db
          .prepare(
            "DELETE FROM reminders WHERE scope=? AND id=? AND paused=1 AND target IS NULL",
          )
          .run(taskScope(scope), q.id).changes;
      // Do not accept a legacy bridge's approval or run a window in the main chat.
      if (r.mode === "window" && (q.window !== true || q.isolated !== true))
        return false;
      if (r.due <= now && (r.mode === "em" || q.inline)) return false;
      const due = r.due > now ? r.due : next(now, r.mode, r.clock, r.zone);
      return !!db
        .prepare(
          "UPDATE reminders SET target=?,paused=0,due=? WHERE scope=? AND id=? AND paused=1",
        )
        // Legacy targets are decimal conversation keys; never upgrade a previous approval.
        .run(
          q.isolated ? "isolated:" + q.target : q.target,
          due,
          taskScope(scope),
          q.id,
        ).changes;
    }
    const watches = q.predicate === predicate;
    if (q.op === "due")
      return (
        !!first(q.task ? taskScope(scope) : scope, now) ||
        !!(q.task && watches && first(watchScope(scope), now))
      );
    if (q.op === "finish")
      return db
        .prepare(
          `UPDATE history SET status=(CASE WHEN status LIKE 'diagnostic %' THEN 'diagnostic ' ELSE '' END)||?
           WHERE rowid=? AND scope=? AND status NOT IN ('failed','delivery uncertain','diagnostic delivery uncertain')`,
        )
        .run(q.status ?? (q.ok ? "sent" : "failed"), q.ticket, scope).changes;
    db.exec("BEGIN IMMEDIATE");
    try {
      if (q.op === "command") {
        const old = db
          .prepare("SELECT answer FROM receipts WHERE scope=? AND request=?")
          .get(scope, q.request);
        if (old) return old.answer;
        const answer = command(scope, q.text, now);
        // Retain only the last command receipt, not the message contents of old reminders.
        db.prepare("DELETE FROM receipts WHERE scope=?").run(scope);
        db.prepare("INSERT INTO receipts VALUES(?,?,?)").run(
          scope,
          q.request,
          answer,
        );
        return answer;
      }
      if (q.op === "report" || q.op === "context") {
        const cutoff = now - 86400000;
        db.prepare("DELETE FROM reports WHERE at<=?").run(cutoff);
        if (q.op === "report") {
          if (
            !db
              .prepare(
                "SELECT 1 FROM history WHERE rowid=? AND scope=? AND id=? AND status='answered'",
              )
              .get(q.ticket, scope, q.id)
          )
            return false;
          db.prepare(
            "INSERT OR IGNORE INTO reports(scope,main,at,task,lane,tag,digest) VALUES(?,?,?,?,?,?,?)",
          ).run(scope, q.main, now, q.id, q.lane, q.tag, q.digest);
          db.prepare(
            "DELETE FROM reports WHERE scope=? AND main=? AND rowid NOT IN (SELECT rowid FROM reports WHERE scope=? AND main=? ORDER BY at DESC,rowid DESC LIMIT 3)",
          ).run(scope, q.main, scope, q.main);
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
          return !!db
            .prepare(
              "SELECT 1 FROM reports WHERE scope=? AND main=? AND (turn IS NULL OR turn=?) AND at<? AND at>? LIMIT 1",
            )
            .get(scope, q.main, q.turn, q.at, q.since);
        if (!q.check)
          db.prepare(
            "UPDATE reports SET turn=? WHERE scope=? AND main=? AND turn IS NULL AND at<? AND at>?",
          ).run(q.turn, scope, q.main, q.at, q.since);
        return db
          .prepare(
            "SELECT task,lane,tag,digest,at FROM reports WHERE scope=? AND main=? AND turn=? AND at>? ORDER BY at,rowid",
          )
          .all(scope, q.main, q.turn, q.since);
      }
      if (q.op === "claimTask") {
        const r = q.busy
          ? (db
              .prepare(
                "SELECT * FROM reminders WHERE scope=? AND paused=0 AND due<=? AND target LIKE 'isolated:%' ORDER BY due,id LIMIT 1",
              )
              .get(taskScope(scope), now) as Row | undefined)
          : first(taskScope(scope), now);
        if (!r && watches && q.isolation === true) {
          const watch = first(watchScope(scope), now);
          if (watch)
            return claimWatch(watch, q.target, now, (status) =>
              record(scope, watch.id, now, status),
            );
        }
        if (!r?.remaining || !r.target) return null;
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
          db.prepare(
            "UPDATE reminders SET paused=1,target=NULL,revision=revision+1 WHERE id=?",
          ).run(r.id);
        else if (
          window?.remaining === 0 ||
          r.remaining === 1 ||
          r.mode === "em"
        )
          db.prepare("DELETE FROM reminders WHERE id=?").run(r.id);
        else
          db.prepare("UPDATE reminders SET remaining=?,due=? WHERE id=?").run(
            window?.remaining ?? r.remaining - 1,
            window?.due ?? next(now, r.mode, r.clock, r.zone),
            r.id,
          );
        const ticket = record(scope, r.id, now, skip ? "skipped" : "claimed");
        return { ticket, id: r.id, prompt: r.body, skip, isolated };
      }
      if (q.op !== "claim") throw Error("Unknown operation");
      const r = first(scope, now);
      if (!r) return null;
      if (r.mode === "em")
        db.prepare("DELETE FROM reminders WHERE id=?").run(r.id);
      else
        db.prepare("UPDATE reminders SET due=? WHERE id=?").run(
          next(now, r.mode, r.clock, r.zone),
          r.id,
        );
      const ticket = record(scope, r.id, now, "unknown");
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
    close() {
      bus.unsubscribe(receive);
      db.close();
    },
  };
}
