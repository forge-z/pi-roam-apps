import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import type { Command, State, Version } from "./contract.ts";
import { diff, validate } from "./core.ts";

export function store(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA secure_delete=ON;
 CREATE TABLE IF NOT EXISTS drafts(owner TEXT NOT NULL,id TEXT NOT NULL,versions TEXT NOT NULL,PRIMARY KEY(owner,id))`);
  function apply(owner: string, input: Command): State {
    const rows = db
      .prepare("SELECT id,versions FROM drafts WHERE owner=?")
      .all(owner);
    const docs = rows.map((row) => ({
      id: String(row.id),
      versions: JSON.parse(String(row.versions)) as Version[],
    }));
    const { action, id, revision, target } = input;
    const selected = docs.find((d) => d.id === id);
    function view(message = "", focus?: typeof selected): State {
      return {
        message,
        items: docs
          .map((d) => ({ id: d.id, head: d.versions[0]! }))
          .sort((a, b) => b.head.at - a.head.at),
        history: focus?.versions.slice(1) ?? [],
        ...(focus ? { selected: focus.id } : {}),
      };
    }
    if (action === "list") return view();
    if (action === "open")
      return selected
        ? view("", selected)
        : view("Draft unavailable. Reload the library.");
    const creating = action === "create";
    if (creating) {
      if (id !== undefined || revision !== undefined || docs.length >= 30)
        return view("Cannot create draft. Library limit: 30.");
    } else if (!selected || selected.versions[0]!.revision !== revision)
      return view(
        "Draft changed or removed. Keep a copy of your edits, then reload.",
      );
    if (action === "delete" && selected) {
      db.prepare("DELETE FROM drafts WHERE owner=? AND id=?").run(
        owner,
        selected.id,
      );
      docs.splice(docs.indexOf(selected), 1);
      return view();
    }
    const restored =
      action === "restore"
        ? selected?.versions.slice(1).find((v) => v.revision === target)
        : undefined;
    const draft = action === "restore" ? restored?.draft : input.draft;
    if (!draft) return view("Draft or revision unavailable.");
    const error = validate(draft);
    if (error) return view(error);
    if (
      docs.some(
        (d) => d !== selected && d.versions[0]!.draft.name === draft.name,
      )
    )
      return view("Name taken. Choose a different name.");
    if (selected && !diff(selected.versions[0]!.draft, draft))
      return view("No changes.");
    const doc = selected ?? { id: randomUUID(), versions: [] as Version[] };
    doc.versions.unshift({
      draft,
      revision: (revision ?? 0) + 1,
      at: Date.now(),
      ...(restored ? { restoredFrom: restored.revision } : {}),
    });
    doc.versions.splice(20);
    if (!selected) docs.push(doc);
    db.prepare(
      "INSERT INTO drafts VALUES (?,?,?) ON CONFLICT(owner,id) DO UPDATE SET versions=excluded.versions",
    ).run(owner, doc.id, JSON.stringify(doc.versions));
    return view("", doc);
  }
  return {
    change(owner: string, input: Command) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = apply(owner, input);
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}
