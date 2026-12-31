import { Builder, check, maxCorners, point, type Point } from "./geometry.ts";

const unsupported =
  "STEP requires one FACETED_BREP with simple convex POLY_LOOP faces. For other models, export a triangulated STL or OBJ.";

// A narrow Part 21 subset, not a CAD kernel. Never scan for entities inside
// strings/comments or construct a recursive object graph from references.
function* records(source: string) {
  const token =
    /\s+|#[0-9]{1,10}|[A-Za-z_][A-Za-z_0-9-]*|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?|\.[A-Za-z]+\.|[()*,;=$]/y;
  let record: string[] = [];
  let budget = 2_000_000;
  for (let i = 0; i < source.length;) {
    check(--budget >= 0, "STEP too complex. Export a simpler mesh.");
    if (source.startsWith("/*", i)) {
      const end = source.indexOf("*/", i + 2);
      check(end >= 0, unsupported);
      i = end + 2;
      continue;
    }
    if (source[i] === "'") {
      // Empty strings and doubled apostrophes are common in product labels.
      do {
        const end = source.indexOf("'", i + 1);
        check(end >= 0, unsupported);
        i = end + 1;
      } while (source[i] === "'");
      record.push("'");
    } else {
      token.lastIndex = i;
      const match = token.exec(source);
      check(match, unsupported);
      i = token.lastIndex;
      if (match[0] === ";") {
        check(record.length, unsupported);
        yield record;
        record = [];
      } else if (!/^\s/.test(match[0])) {
        check(match[0].length <= 128, unsupported);
        record.push(match[0].toUpperCase());
      }
    }
    check(record.length <= 65_536, unsupported);
  }
  check(!record.length, unsupported);
}

export function faceted(source: string) {
  const input = records(source);
  function next(): string[] {
    const record = input.next();
    check(!record.done, unsupported);
    return record.value;
  }
  const line = (record: string[], word: string) =>
    record.length === 1 && record[0] === word;
  check(line(next(), "ISO-10303-21") && line(next(), "HEADER"), unsupported);
  while (!line(next(), "ENDSEC")) {
    /* descriptive header */
  }
  check(line(next(), "DATA"), unsupported);
  const entities = new Map<string, string[]>();
  const excluded = new Set([
    "ADVANCED_FACE",
    "MANIFOLD_SOLID_BREP",
    "BREP_WITH_VOIDS",
    "MAPPED_ITEM",
    "NEXT_ASSEMBLY_USAGE_OCCURRENCE",
    "ITEM_DEFINED_TRANSFORMATION",
  ]);
  let root: string | undefined;
  for (let r = next(); !line(r, "ENDSEC"); r = next()) {
    const [id, eq, kind] = r;
    check(
      id.startsWith("#") && eq === "=" && kind && r.at(-1) === ")",
      unsupported,
    );
    check(!entities.has(id) && entities.size < 100_000, unsupported);
    check(!r.some((t) => excluded.has(t)), unsupported);
    if (kind === "FACETED_BREP") {
      check(!root, unsupported);
      root = id;
    }
    entities.set(id, r);
  }
  check(
    root && line(next(), "END-ISO-10303-21") && input.next().done,
    unsupported,
  );

  function args(id: string, ...allowed: string[]) {
    const r = entities.get(id);
    check(
      r &&
        allowed.includes(r[2]) &&
        r[3] === "(" &&
        r[4] === "'" &&
        r[5] === ",",
      unsupported,
    );
    return r.slice(6, -1);
  }
  function list(tokens: string[], limit: number) {
    check(
      tokens[0] === "(" &&
        tokens.at(-1) === ")" &&
        tokens.length >= 3 &&
        tokens.length % 2 === 1 &&
        tokens.length <= 2 * limit + 1,
      unsupported,
    );
    const values: string[] = [];
    for (let i = 1; i < tokens.length - 1; i += 2) {
      check(i === 1 || tokens[i - 1] === ",", unsupported);
      values.push(tokens[i]);
    }
    return values;
  }
  const mesh = new Builder();
  const points = new Map<string, Point>();
  function vertex(id: string) {
    const known = points.get(id);
    if (known) return known;
    const coords = list(args(id, "CARTESIAN_POINT"), 3);
    check(coords.length === 3, unsupported);
    const p = point(coords, 0);
    points.set(id, p);
    return p;
  }
  const shell = args(root, "FACETED_BREP");
  check(shell.length === 1, unsupported);
  const faces = list(args(shell[0], "CLOSED_SHELL"), 32_000);
  check(new Set(faces).size === faces.length, unsupported);
  for (const id of faces) {
    const [bound] = list(args(id, "FACE"), 1);
    const refs = args(bound, "FACE_OUTER_BOUND", "FACE_BOUND");
    check(
      refs.length === 3 && refs[1] === "," && [".T.", ".F."].includes(refs[2]),
      unsupported,
    );
    const face = list(args(refs[0], "POLY_LOOP"), maxCorners).map(vertex);
    mesh.add(refs[2] === ".T." ? face : face.reverse());
  }
  return mesh.build("Faceted STEP");
}
