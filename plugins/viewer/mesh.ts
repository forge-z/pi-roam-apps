import {
  Builder,
  check,
  coordinate,
  maxCorners,
  maxTriangles,
  ModelError,
  point,
  scalar,
  type Point,
} from "./geometry.ts";
import { faceted } from "./step.ts";

export const maxBytes = 12 * 1024 * 1024;
const formats = "Choose STL, OBJ or simple faceted STEP (.stp or .step).";
function extension(name: string) {
  const ext = /\.(stl|obj|stp|step)$/i.exec(name)?.[1];
  check(ext, formats);
  return ext.toLowerCase();
}
function size(n: number) {
  check(n > 0 && n <= maxBytes, "Choose a nonempty file up to 12 MiB.");
}
export async function load(file: File, signal: AbortSignal) {
  extension(file.name);
  size(file.size);
  signal.throwIfAborted();
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  check(data.byteLength === file.size);
  return parse(file.name, data);
}
function text(data: ArrayBuffer) {
  try {
    const source = new TextDecoder("utf-8", { fatal: true }).decode(data);
    check(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(source));
    return source;
  } catch {
    throw new ModelError("Invalid UTF-8 text or broken binary STL.");
  }
}
export function parse(name: string, data: ArrayBuffer) {
  size(data.byteLength);
  switch (extension(name)) {
    case "stl": {
      const view = new DataView(data);
      // Binary headers may themselves begin with "solid".
      if (
        data.byteLength >= 84 &&
        84 + 50 * view.getUint32(80, true) === data.byteLength
      )
        return binary(view);
      return ascii(text(data));
    }
    case "obj":
      return obj(text(data));
    default:
      return faceted(text(data));
  }
}
function binary(view: DataView) {
  const mesh = new Builder();
  check(view.getUint32(80, true) <= maxTriangles, "Maximum 150,000 triangles.");
  let offset = 84;
  const read = () => {
    const n = coordinate(view.getFloat32(offset, true));
    offset += 4;
    return n;
  };
  const vertex = (): Point => [read(), read(), read()];
  while (offset < view.byteLength) {
    vertex(); // ignore supplied normal
    mesh.add([vertex(), vertex(), vertex()]);
    offset += 2; // attribute field, not a byte count to follow
  }
  return mesh.build("Binary STL");
}

function* lines(source: string) {
  let count = 0;
  for (const [line] of source.matchAll(/[^\r\n]+/g)) {
    check(
      ++count <= 1_200_000 && line.length <= 4096,
      "Too many lines or a line longer than 4,096 characters.",
    );
    const trimmed = line.trim();
    if (trimmed) yield trimmed;
  }
}
function ascii(source: string) {
  const mesh = new Builder();
  const vertices: Point[] = [];
  let expected = "solid";
  for (const line of lines(source)) {
    const words = line.toLowerCase().split(/\s+/);
    const tag = words[0];
    if (expected === "solid") {
      check(
        tag === "solid",
        "Expected an ASCII STL solid or exact-length binary STL.",
      );
      expected = "facet";
    } else if (expected === "facet" && tag === "endsolid") {
      expected = "solid";
    } else {
      check(tag === expected);
      switch (tag) {
        case "facet":
          check(words.length === 5 && words[1] === "normal");
          point(words, 2);
          expected = "outer";
          break;
        case "outer":
          check(words.length === 2 && words[1] === "loop");
          expected = "vertex";
          break;
        case "vertex":
          check(words.length === 4);
          vertices.push(point(words, 1));
          if (vertices.length === 3) expected = "endloop";
          break;
        case "endloop":
          check(words.length === 1);
          expected = "endfacet";
          break;
        case "endfacet":
          check(words.length === 1);
          mesh.add(vertices);
          vertices.length = 0;
          expected = "facet";
      }
    }
  }
  check(expected === "solid", "Incomplete ASCII STL.");
  return mesh.build("ASCII STL");
}
function index(token: string, count: number) {
  check(/^[+-]?\d{1,9}$/.test(token));
  const raw = Number(token);
  const i = raw < 0 ? count + raw : raw - 1;
  check(i >= 0 && i < count, "Invalid OBJ index.");
  return i;
}
function obj(source: string) {
  const mesh = new Builder();
  const vertices: Point[] = [];
  let normals = 0,
    tex = 0;
  for (const line of lines(source)) {
    const record = line.split("#", 1)[0].trim();
    if (!record) continue;
    const words = record.split(/\s+/);
    switch (words[0]) {
      case "v":
        check(vertices.length < 300_000, "Maximum 300,000 OBJ vertices.");
        check(
          words.length === 4 || (words.length === 5 && scalar(words[4]) === 1),
        );
        vertices.push(point(words, 1));
        break;
      case "vn":
        check(words.length === 4);
        point(words, 1);
        normals++;
        break;
      case "vt":
        check(words.length >= 2 && words.length <= 4);
        words.slice(1).forEach(scalar);
        tex++;
        break;
      case "f":
        check(words.length <= maxCorners + 1, "Maximum 32 OBJ face corners.");
        mesh.add(
          words.slice(1).map((ref) => {
            const fields = ref.split("/");
            check(fields.length <= 3 && fields.at(-1));
            if (fields[1]) index(fields[1], tex);
            if (fields[2]) index(fields[2], normals);
            return vertices[index(fields[0], vertices.length)];
          }),
        );
        break;
      case "g":
      case "o":
      case "s":
      case "mtllib":
      case "usemtl":
        break; // no names, materials, links or textures
      default:
        throw new ModelError("Only OBJ polygon meshes are supported.");
    }
  }
  return mesh.build("OBJ");
}
