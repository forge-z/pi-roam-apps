import test from "node:test";
import assert from "node:assert/strict";
import { example } from "./sample.ts";
import {
  home,
  keyView,
  magnify,
  project,
  raster,
  renderer,
  turn,
} from "./view.ts";

function frame(width = 101, height = 101) {
  return {
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
    depth: new Float32Array(width * height),
  };
}
test("orthographic camera rotates real 3D coordinates, keeping model unchanged", () => {
  const axes = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const dst = axes.slice();
  for (const [yaw, pitch, expected] of [
    [0, 0, [1, 0, 0, 0, 0, -1, 0, -1, 0]],
    [90, 0, [0, 0, 1, 1, 0, 0, 0, -1, 0]],
    [0, 90, [1, 0, 0, 0, -1, 0, 0, 0, 1]],
  ]) {
    project(axes, dst, { yaw, pitch, zoom: 1 });
    assert.deepEqual(
      Array.from(dst, (x) => Math.round(x) || 0),
      expected,
    );
  }
  assert.equal(axes[0], 1);
  assert.deepEqual(keyView(home, "ArrowLeft"), turn(home, -15, 0));
  assert.deepEqual(keyView(home, "ArrowDown"), turn(home, 0, 15));
  assert.equal(keyView(home, "Escape"), undefined);
  assert.equal(keyView(magnify(home, 1e9), "+").zoom, 12);
  assert.equal(keyView(magnify(home, 0), "-").zoom, 0.25);
  assert.deepEqual(keyView(turn(home, 80, 5), "Home"), home);
});

test("z-buffer resolves intersecting triangles per pixel, in either draw order and winding", () => {
  const flat = [-1, -1, 0, 0, 1, 0, 1, -1, 0];
  const angled = [-1, -1, -1, 1, -1, 1, 0, 1, 0];
  const left = 50 * 101 + 40,
    right = left + 20;
  for (const positions of [
    [...flat, ...angled],
    [...angled, ...flat],
  ]) {
    const target = frame();
    assert.ok(raster(new Float32Array(positions), 1, target));
    assert.equal(target.depth[left], 0);
    assert.ok(target.depth[right] > 0.2);
    assert.notEqual(target.data[4 * left], target.data[4 * right]);
    assert.equal(target.data[3], 0);
    assert.equal(target.data[4 * left + 3], 255);
  }
});

test("canvas output changes on rotation and zoom, resizes with the pane and caps pixels", () => {
  const frames = [];
  const canvas = {
    clientWidth: 160,
    clientHeight: 160,
    getContext(kind) {
      assert.equal(kind, "2d");
      return {
        createImageData: frame,
        putImageData(image) {
          frames.push(image.data.slice());
        },
      };
    },
  };
  const draw = renderer(canvas, example.positions);
  const top = { pitch: 90, yaw: 0, zoom: 1 };
  assert.equal(draw(top, 1), "");
  assert.equal(draw(magnify(top, 0.5), 1), "");
  assert.equal(draw(home, 1), "");
  assert.equal(frames[0][4 * (80 * 160 + 80) + 3], 0, "hole in the ring");
  assert.notDeepEqual(frames[0], frames[2]);
  assert.ok(
    frames[0].filter(Boolean).length > frames[1].filter(Boolean).length * 3,
  );
  canvas.clientWidth = 900;
  draw(home, 4);
  assert.equal(canvas.width, 1200);
  assert.equal(canvas.height, 213);
  assert.match(
    renderer({ getContext: () => null }, example.positions)(home, 1),
    /unavailable/,
  );
});

test("pathological overdraw stops within bounded work", () => {
  const triangles = new Float32Array(
    Array(2000).fill([-1, -1, 0, 0, 1, 0, 1, -1, 0]).flat(),
  );
  assert.equal(raster(triangles, 1, frame()), false);
});
