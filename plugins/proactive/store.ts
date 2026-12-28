import { DatabaseSync } from "node:sqlite";
import type { Policy } from "./defaults.ts";
import type { Data } from "./core.ts";
export function store(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE IF NOT EXISTS reviews(session TEXT PRIMARY KEY, person TEXT NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS defaults(person TEXT NOT NULL,scope TEXT NOT NULL,settings TEXT NOT NULL,PRIMARY KEY(person,scope))`);
  const sql = db.createTagStore();
  return {
    get(session: string, person: string): Data | undefined {
      const row = sql.get`SELECT data FROM reviews WHERE session=${session} AND person=${person}`;
      return row ? JSON.parse(String(row.data)) : undefined;
    },
    put(session: string, person: string, data: Data) {
      const result = sql.run`INSERT INTO reviews VALUES(${session},${person},${JSON.stringify(data)})
        ON CONFLICT(session) DO UPDATE SET data=excluded.data WHERE reviews.person=excluded.person`;
      if (!result.changes) throw Error("Unavailable");
    },
    clear(session: string, person: string) {
      sql.run`DELETE FROM reviews WHERE session=${session} AND person=${person}`;
    },
    policy(person: string, scope: string): Policy {
      const row = sql.get`SELECT settings FROM defaults WHERE person=${person} AND scope=${scope}`;
      return row ? JSON.parse(String(row.settings)) : { version: "" };
    },
    replace(person: string, scope: string, expected: string, policy: Policy) {
      const value = JSON.stringify(policy);
      const result = expected
        ? sql.run`UPDATE defaults SET settings=${value} WHERE person=${person} AND scope=${scope}
            AND json_extract(settings,'$.version')=${expected}`
        : sql.run`INSERT OR IGNORE INTO defaults VALUES(${person},${scope},${value})`;
      return !!result.changes;
    },
    enabled() {
      return sql.all`SELECT session,person FROM reviews WHERE json_extract(data,'$.paused')=0
        AND (json_extract(data,'$.tasks')=1 OR json_extract(data,'$.pin')!=''
          OR person IN (SELECT person FROM defaults WHERE scope LIKE 'place:%' AND json_extract(settings,'$.tasks')=1))` as {
        session: string;
        person: string;
      }[];
    },
    close() {
      db.close();
    },
  };
}
