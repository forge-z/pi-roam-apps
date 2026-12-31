import { fold } from "./concepts.ts";
import { searchPage, stored, type Note, type Snapshot } from "./core.ts";

const generatedKinds = ["auto", "episode", "procedure"] as const;
export const noteKinds = ["all", "manual", ...generatedKinds] as const;
export type NoteKind = (typeof noteKinds)[number];
export function noteKind(key: string) {
  if (key.startsWith("memory.")) return;
  for (const kind of generatedKinds)
    if (key.startsWith(kind + ".")) return kind;
  return "manual";
}

// Locate the first occurrence of each term in the original text. Folded offsets
// alone are wrong for e.g. decomposed accents. Include trailing combining marks.
function textRange(text: string, terms: string[]) {
  const line = fold(text);
  let first = line.length,
    last = 0;
  for (const term of terms) {
    const at = line.indexOf(term);
    if (at < 0) return;
    first = Math.min(first, at);
    last = Math.max(last, at + term.length);
  }
  let original = 0,
    folded = 0,
    start = 0;
  for (const char of text) {
    const width = fold(char).length;
    if (width && folded >= last) break;
    if (folded <= first) start = original;
    folded += width;
    original += char.length;
  }
  return { start, end: original };
}

export const citationLimit = 1024;
// Only identifiers and a half-open UTF-16 range; never embed text or source
// labels. Escape opaque revisions, including malformed UTF-16 in old data.
const id = (s: string) => encodeURIComponent(JSON.stringify(s).slice(1, -1));
function cite(book: string, n: Note, start: number, end: number) {
  const { key, revision, text } = n;
  const citation = `pm1:${id(book)}:${key}@${id(revision)}#${start}-${end}`;
  return { key, revision, text, start, end, citation };
}
export type CitedNote = ReturnType<typeof cite>;
type Resolution =
  | { status: "current"; hit: CitedNote }
  | { status: "invalid" | "wrong-book" | "missing" | "stale" };

// Manual reads of one already-authorized book, not the automatic recall path.
export function citedSearch(
  data: Snapshot,
  book: string,
  query: string,
  offset = 0,
  related = false,
  kind: NoteKind = "all",
) {
  const entries = stored(data).filter(({ key }) => {
    const type = noteKind(key);
    return type && (kind === "all" || kind === type);
  });
  const terms = fold(query).split(/\s+/).filter(Boolean);
  const { total, literal, notes } = searchPage(entries, query, offset, related);
  const hits = notes.map((n, i) => {
    const exact = offset + i < literal;
    const range = exact && terms.length ? textRange(n.text, terms) : undefined;
    const match = !terms.length
      ? "all"
      : !exact
        ? "related"
        : range
          ? "text"
          : "metadata";
    return {
      ...cite(book, n, range?.start ?? 0, range?.end ?? n.text.length),
      match,
    };
  });
  return { total, hits };
}

// Never dereference a book supplied by a citation, follow a renamed key, or
// silently substitute the current note (or a historical copy) after an edit.
export function resolveCitation(
  data: Snapshot,
  book: string,
  citation: string,
): Resolution {
  const invalid = { status: "invalid" } as const;
  if (citation.length > citationLimit) return invalid;
  const parts =
    /^pm1:([^:\s]+):([a-z0-9][a-z0-9._-]{0,63})@([^#\s]+)#(\d{1,3})-(\d{1,3})$/.exec(
      citation,
    );
  if (!parts || !noteKind(parts[2])) return invalid;
  const [, origin, key, revision, from, to] = parts;
  if (origin !== id(book)) return { status: "wrong-book" } as const;
  const n = stored(data).find((note) => note.key === key);
  if (!n) return { status: "missing" } as const;
  if (revision !== id(n.revision)) return { status: "stale" } as const;
  const start = Number(from),
    end = Number(to);
  const split = (at: number) =>
    /[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(n.text.slice(at - 1, at + 1));
  if (start >= end || end > n.text.length || split(start) || split(end))
    return invalid;
  const hit = cite(book, n, start, end);
  if (hit.citation !== citation) return invalid;
  return { status: "current", hit } as const;
}
