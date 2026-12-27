import { DatabaseSync } from "node:sqlite";
import type { Policy } from "./defaults.ts";
import type { Data } from "./core.ts";
export function store(file: string) {
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS reviews(session TEXT PRIMARY KEY, person TEXT NOT NULL, data TEXT NOT NULL)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS defaults(person TEXT NOT NULL,scope TEXT NOT NULL,settings TEXT NOT NULL,PRIMARY KEY(person,scope))",
  );
  return {
    get(session: string, person: string): Data | undefined {
      const row = db
        .prepare("SELECT data FROM reviews WHERE session=? AND person=?")
        .get(session, person);
      return row ? JSON.parse(String(row.data)) : undefined;
    },
    put(session: string, person: string, data: Data) {
      const result = db
        .prepare(
          "INSERT INTO reviews VALUES(?,?,?) ON CONFLICT(session) DO UPDATE SET data=excluded.data WHERE reviews.person=excluded.person",
        )
        .run(session, person, JSON.stringify(data));
      if (!result.changes) throw Error("Unavailable");
    },
    clear(session: string, person: string) {
      db.prepare("DELETE FROM reviews WHERE session=? AND person=?").run(
        session,
        person,
      );
    },
    policy(person: string, scope: string): Policy {
      const row = db
        .prepare("SELECT settings FROM defaults WHERE person=? AND scope=?")
        .get(person, scope);
      return row ? JSON.parse(String(row.settings)) : { version: "" };
    },
    replace(person: string, scope: string, expected: string, policy: Policy) {
      const value = JSON.stringify(policy);
      return !!(
        expected
          ? db
              .prepare(
                "UPDATE defaults SET settings=? WHERE person=? AND scope=? AND json_extract(settings,'$.version')=?",
              )
              .run(value, person, scope, expected)
          : db
              .prepare("INSERT OR IGNORE INTO defaults VALUES(?,?,?)")
              .run(person, scope, value)
      ).changes;
    },
    enabled() {
      return db
        .prepare(
          `SELECT session,person FROM reviews WHERE json_extract(data,'$.paused')=0 AND (json_extract(data,'$.tasks')=1 OR json_extract(data,'$.pin')!=''
          OR person IN (SELECT person FROM defaults WHERE scope LIKE 'place:%' AND json_extract(settings,'$.tasks')=1))`,
        )
        .all() as { session: string; person: string }[];
    },
    close() {
      db.close();
    },
  };
}
