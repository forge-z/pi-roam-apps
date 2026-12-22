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
};
export function next(now: number, mode: Repeat, clock: string, zone: string) {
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
export function openAgenda(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS reminders(id INTEGER PRIMARY KEY AUTOINCREMENT,scope TEXT,body TEXT,due INTEGER,mode TEXT,clock TEXT,zone TEXT,paused INTEGER DEFAULT 0);
    CREATE INDEX IF NOT EXISTS upcoming ON reminders(scope,paused,due);
    CREATE TABLE IF NOT EXISTS history(scope TEXT,id INTEGER,at INTEGER,status TEXT);
    CREATE TABLE IF NOT EXISTS receipts(scope TEXT,request INTEGER,answer TEXT,PRIMARY KEY(scope,request));`);
  function first(scope: string, now: number) {
    return db
      .prepare(
        "SELECT * FROM reminders WHERE scope=? AND paused=0 AND due<=? ORDER BY due,id LIMIT 1",
      )
      .get(scope, now) as Row | undefined;
  }
  function describe(r: Row) {
    return `#${r.id} · ${r.mode === "em" ? "Once" : r.mode === "diario" ? "Daily" : r.mode === "uteis" ? "Weekdays" : r.mode.toUpperCase()} · ${r.paused ? "Paused" : stamp(r.due, r.zone)}\n${r.body.slice(0, 90)}`;
  }
  function command(scope: string, text: string, now: number) {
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
        db.prepare("DELETE FROM reminders WHERE scope=? AND id=?").run(
          scope,
          r.id,
        );
        return `Deleted #${r.id}.`;
      }
      if (r.mode === "em") return "One-time reminders cannot be paused.";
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
    return db
      .prepare(
        "SELECT id,body,due,mode,clock,zone,paused FROM reminders WHERE scope=? ORDER BY due",
      )
      .all(scope) as Row[];
  }
  function manage(
    scope: string,
    input: {
      action: string;
      id?: number;
      text?: string;
      when?: string;
      zone?: string;
    },
    now: number,
  ) {
    const { action, id } = input;
    const rows = rowsFor(scope);
    if (action === "list")
      return rows.map(describe).join("\n") || "No reminders.";
    if (action === "history") return command(scope, "historico", now);
    const old = rows.find((r) => r.id === id);
    if (action !== "create" && !old) return "Reminder not found.";
    if (action === "get") return describe(old!) + "\n" + old!.body;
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
      return "Cannot create: omit id and keep at most 16 reminders.";
    const body = (input.text ?? old?.body ?? "").trim();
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
        else if (repeat) {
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
  function handle(q: any, now = Date.now()) {
    const scope = q.scope;
    if (q.op === "rows") return rowsFor(scope);
    if (q.op === "manage") return manage(scope, q.input, now);
    if (q.op === "due") return !!first(scope, now);
    if (q.op === "finish")
      return db
        .prepare("UPDATE history SET status=? WHERE rowid=? AND scope=?")
        .run(q.ok ? "sent" : "failed", q.ticket, scope).changes;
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
      const ticket = Number(
        db
          .prepare("INSERT INTO history VALUES(?,?,?,?)")
          .run(scope, r.id, now, "unknown").lastInsertRowid,
      );
      db.prepare(
        "DELETE FROM history WHERE scope=? AND rowid NOT IN (SELECT rowid FROM history WHERE scope=? ORDER BY rowid DESC LIMIT 50)",
      ).run(scope, scope);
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
