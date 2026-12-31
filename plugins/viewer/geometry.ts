// Parse only numeric geometry. Never include file content in diagnostics.
export class ModelError extends Error {}
export function check(
  ok: unknown,
  message = "Invalid or unsupported mesh data.",
): asserts ok {
  if (!ok) throw new ModelError(message);
}
export type Point = [number, number, number];
export const maxTriangles = 150_000;
export const maxCorners = 32;
export function scalar(token: string): number {
  check(
    token.length <= 40 &&
      /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(token),
  );
  return coordinate(Number(token));
}
export function coordinate(n: number) {
  check(
    Math.abs(n) <= 1e30 && (n === 0 || Math.abs(n) >= 1e-30),
    "Invalid or out-of-range coordinate.",
  );
  return n;
}
export function point(words: string[], start: number): Point {
  return [
    scalar(words[start]),
    scalar(words[start + 1]),
    scalar(words[start + 2]),
  ];
}

function minus(a: Point, b: Point): Point {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross([x, y, z]: Point, [a, b, c]: Point): Point {
  return [y * c - z * b, z * a - x * c, x * b - y * a];
}
function dot(a: Point, b: Point) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

// Only triangulate a planar, strictly convex loop. Test all points against
// every edge, not just adjacent turns (a star also has like-signed turns).
function convex(face: Point[]) {
  const v = face.map((p) => minus(p, face[0]));
  const normal = cross(v[1], v[2]);
  const tolerance =
    Math.sqrt(dot(normal, normal) * Math.max(...v.map((p) => dot(p, p)))) *
    1e-6;
  for (let i = 0; i < v.length; i++) {
    if (Math.abs(dot(normal, v[i])) > tolerance) return false;
    const j = (i + 1) % v.length,
      edge = minus(v[j], v[i]);
    for (let k = 0; k < v.length; k++) {
      if (
        k !== i &&
        k !== j &&
        dot(cross(edge, minus(v[k], v[i])), normal) <= 0
      )
        return false;
    }
  }
  return true;
}

export type Mesh = {
  format: string;
  positions: Float32Array;
  size: Point;
  skipped: number;
};

export class Builder {
  private xyz: number[] = [];
  private min: Point = [Infinity, Infinity, Infinity];
  private max: Point = [-Infinity, -Infinity, -Infinity];
  private skipped = 0;
  add(face: Point[]) {
    check(
      face.length >= 3 && face.length <= maxCorners,
      "Each face needs 3 to 32 corners.",
    );
    check(
      this.xyz.length / 9 + this.skipped + face.length - 2 <= maxTriangles,
      "Maximum 150,000 triangles.",
    );
    check(
      face.length === 3 || convex(face),
      "Export non-convex or non-planar faces as triangles first.",
    );
    for (let i = 2; i < face.length; i++) {
      const a = face[0],
        b = face[i - 1],
        c = face[i];
      const n = cross(minus(b, a), minus(c, a));
      if (!dot(n, n)) {
        this.skipped++;
        continue;
      }
      for (const p of [a, b, c]) {
        for (let j = 0; j < 3; j++) {
          this.min[j] = Math.min(this.min[j], p[j]);
          this.max[j] = Math.max(this.max[j], p[j]);
          this.xyz.push(p[j]);
        }
      }
    }
  }
  build(format: string): Mesh {
    check(this.xyz.length, "No usable triangles found.");
    const size = minus(this.max, this.min);
    const radius = Math.hypot(...size) / 2;
    const positions = new Float32Array(this.xyz.length);
    for (let i = 0; i < positions.length; i++) {
      const axis = i % 3;
      positions[i] = (this.xyz[i] - this.min[axis] - size[axis] / 2) / radius;
    }
    return { format, positions, size, skipped: this.skipped };
  }
}
