import { DatabaseSync } from "node:sqlite";
import type { Data } from "./core.ts";
export function store(file: string) {
  const db = new DatabaseSync(file);
  db.exec(
    "CREATE TABLE IF NOT EXISTS reviews(session TEXT PRIMARY KEY, person TEXT NOT NULL, data TEXT NOT NULL)",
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
    enabled() {
      return db
        .prepare(
          `SELECT session,person FROM reviews WHERE json_extract(data,'$.paused')=0 AND (json_extract(data,'$.tasks')=1 OR json_extract(data,'$.pin')!='')`,
        )
        .all() as { session: string; person: string }[];
    },
    close() {
      db.close();
    },
  };
}
