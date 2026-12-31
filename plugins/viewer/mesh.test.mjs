import test from "node:test";
import assert from "node:assert/strict";
import { ModelError, maxTriangles } from "./geometry.ts";
import { load, maxBytes, parse } from "./mesh.ts";

const bytes = (s) => new TextEncoder().encode(s).buffer;
const decode = (type, s) => parse(`part.${type}`, bytes(s));
const triangle = `solid example
facet normal 0 0 1
  outer loop
    vertex 0 0 0
    vertex 3.0 0 0
    vertex 0 4e0 0
  endloop
endfacet
endsolid example`;
const quad = `v 0 0 0
v 3 0 0 1
v 3 4 0
v 0 4 0`;

function binary() {
  const data = new ArrayBuffer(134);
  new Uint8Array(data).set(
    new Uint8Array(bytes("solid <script>not a text file")),
  );
  const view = new DataView(data);
  view.setUint32(80, 1, true);
  view.setFloat32(108, 3, true);
  view.setFloat32(124, 4, true);
  view.setUint16(132, 65535, true);
  return data;
}

test("binary STL with solid header, ASCII STL and OBJ: same normalized 3D triangle", () => {
  const a = parse("part.STL", binary());
  const b = decode("stl", triangle.replaceAll("\n", "\r\n"));
  const c = decode("obj", quad + "\nf 1 2 4");
  for (const mesh of [a, b, c]) {
    assert.deepEqual(mesh.size, [3, 4, 0]);
    assert.deepEqual(
      mesh.positions,
      new Float32Array([-0.6, -0.8, 0, 0.6, -0.8, 0, -0.6, 0.8, 0]),
    );
  }
  assert.equal(a.format, "Binary STL");
  assert.equal(b.format, "ASCII STL");
  assert.equal(decode("stl", triangle + "\n" + triangle).positions.length, 18);
});

test("strict STL lengths, grammar, numeric range and degenerate-only rejection", () => {
  for (const bad of [
    binary().slice(0, 133),
    binary().slice(0, 84),
    bytes(triangle.replace("endfacet", "")),
    bytes(triangle.replace("endloop", "vertex 0 0 0\nendloop")),
    bytes(triangle.replace("4e0", "NaN")),
    bytes(triangle.replace("4e0", "-1e309")),
    bytes(triangle.replace("4e0", "0")),
    bytes(triangle.split("endsolid")[0]),
    bytes("<svg onload=alert(1) />"),
    bytes("solid\nendsolid"),
  ])
    assert.throws(() => parse("part.stl", bad), ModelError);
  for (const number of [Infinity, -Infinity, NaN, 1e35]) {
    const data = binary();
    new DataView(data).setFloat32(108, number, true);
    assert.throws(() => parse("part.stl", data), ModelError);
  }
  const large = new ArrayBuffer(84 + 50 * (maxTriangles + 1));
  new DataView(large).setUint32(80, maxTriangles + 1, true);
  assert.throws(() => parse("part.stl", large), /150,000/);
});

test("OBJ convex n-gons, relative and slash indices, optional normals/UV, ignored materials", () => {
  const model = decode(
    "OBJ",
    `# comment
mtllib ignored.mtl
o test
${quad}
vt 1 0
vn 0 0 1
usemtl blank
f -4/1/1 -3/-1/-1 -2/1/1 -1/1/1 # quad
f 1//1 2//1 3//1
f 1 1 1`,
  );
  assert.equal(model.positions.length, 27);
  assert.equal(model.skipped, 1);
  assert.equal(model.format, "OBJ");
  assert.deepEqual(model.size, [3, 4, 0]);
  assert.ok(!JSON.stringify(model).includes("ignored"));
});

test("OBJ rejects invalid refs, concavity, self-intersections, twisted faces, scripts and line bombs", () => {
  for (const row of [
    "f 1 2 5",
    "f -5 1 2",
    "f 0 1 2",
    "f 1//1 2 3",
    "f 1/1 2 3",
    "f 1/ 2 3",
    "f 1 2",
    "f 1 3 2 4",
    "v 1 1 0\nf 1 2 5 3 4",
    "v 0 4 2\nf 1 2 3 5",
    "f" + " 1".repeat(33),
    "csh echo",
    "call x.obj",
    "<svg>test</svg>",
    "v 0x1 0 0",
    "v 0 1 1e200",
    "#".repeat(4097),
  ]) {
    assert.throws(() => decode("obj", `${quad}\n${row}\nf 1 2 3`), ModelError);
  }
  assert.throws(() => parse("a.obj", new Uint8Array([255]).buffer), ModelError);
});

const step = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('Synthetic; don''t parse #1=ADVANCED_FACE();'),'2;1');
ENDSEC;
DATA;
/* #1=BAD; */
#1=FACETED_BREP('', #2);
#2=CLOSED_SHELL('', (#10,#11,#12,#13));
#10=FACE('', (#20));
#11=FACE('', (#21));
#12=FACE('', (#22));
#13=FACE('', (#23));
#20=FACE_BOUND('', #30, .F.);
#21=FACE_OUTER_BOUND('', #31, .T.);
#22=FACE_OUTER_BOUND('', #32, .T.);
#23=FACE_OUTER_BOUND('', #33, .T.);
#30=POLY_LOOP('', (#40,#41,#42));
#31=POLY_LOOP('', (#40,#41,#43));
#32=POLY_LOOP('', (#41,#42,#43));
#33=POLY_LOOP('', (#42,#40,#43));
#40=CARTESIAN_POINT('', (0.,0.,0.));
#41=CARTESIAN_POINT('', (3.,0.,0.));
#42=CARTESIAN_POINT('', (0.,4.,0.));
#43=CARTESIAN_POINT('', (0.,0.,5.E+0));
ENDSEC;
END-ISO-10303-21;`;

test("faceted STEP resolves forward references, not names or comments; rejects holes, cycles and unsupported geometry", () => {
  for (const suffix of ["stp", "STEP"]) {
    const mesh = decode(suffix, step);
    assert.equal(mesh.format, "Faceted STEP");
    assert.equal(mesh.positions.length, 36);
    assert.deepEqual(mesh.size, [3, 4, 5]);
  }
  for (const bad of [
    step.replace("#2=CLOSED_SHELL", "#1=CLOSED_SHELL"),
    step.replace("(#20)", "(#20,#21)"),
    step.replace("#40,#41", "#30,#41"),
    step.replace("#40,#41", "#90,#41"),
    step.replace("FACETED_BREP", "MANIFOLD_SOLID_BREP"),
    step.replace("#30=POLY_LOOP", "#30=EDGE_LOOP"),
    step.replace("5.E+0", "5.E+999"),
    step.replace("/*", "'"),
    step.replace("*/", ""),
    step.replace("DATA;", "DATA;#99=MAPPED_ITEM('',#2,#3);"),
    step.replace("DATA;", "DATA;#99=FACETED_BREP('',#2);"),
    step.slice(0, -1),
  ])
    assert.throws(() => decode("stp", bad), ModelError);
});

test("guard before reading; cancellation discards in-flight reads; no names in parser errors", async () => {
  const request = new AbortController();
  let reads = 0;
  for (const [name, size] of [
    ["x.html", 20],
    ["x.svg", 20],
    ["x.obj", maxBytes + 1],
    ["x.stl", 0],
  ]) {
    await assert.rejects(
      load(
        {
          name,
          size,
          arrayBuffer() {
            reads++;
          },
        },
        request.signal,
      ),
      ModelError,
    );
  }
  assert.equal(reads, 0);
  const file = new File([triangle], "example.stl");
  assert.equal((await load(file, request.signal)).format, "ASCII STL");
  const pending = load(file, request.signal);
  request.abort();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(
    load(
      new File(["<html>not a model</html>"], "sensitive.obj"),
      new AbortController().signal,
    ),
    (e) => e instanceof ModelError && !/sensitive|html/.test(e.message),
  );
});
