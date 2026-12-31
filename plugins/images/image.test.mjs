import test from "node:test";
import assert from "node:assert/strict";
import {
  fit,
  makeCopy,
  openImage,
  proportional,
  selection,
  validCrop,
  validSize,
} from "./image.ts";

// Browser boundaries are doubles: these tests exercise preflight, transforms
// and resource lifetime without shipping a codec or opening a browser profile.
function browser(t, name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, value });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, name, previous);
    else delete globalThis[name];
  });
}
const size = { width: 12, height: 9 };
const file = (bytes) =>
  new File([Buffer.from(bytes)], "synthetic.txt", { type: "text/plain" });
function png(width = 12, height = 9) {
  const header = Buffer.alloc(33);
  header.write("89504e470d0a1a0a0000000d49484452", "hex");
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return file(header);
}
function gif(frameWidth = 12) {
  return file([
    ...Buffer.from("GIF89a"),
    12,
    0,
    9,
    0,
    0x80,
    0,
    0,
    0,
    0,
    0,
    255,
    255,
    255,
    0x21,
    0xf9,
    4,
    0,
    0,
    0,
    0,
    0,
    0x2c,
    0,
    0,
    0,
    0,
    frameWidth,
    0,
    9,
    0,
    0,
  ]);
}

test("PNG, JPEG with skipped metadata and GIF still are identified by bytes, not name or MIME", async (t) => {
  const types = [];
  browser(t, "createImageBitmap", async (blob) => {
    types.push(blob.type);
    return blob.type === "image/jpeg" ? { width: 9, height: 12 } : size;
  });
  assert.equal((await openImage(png())).format, "PNG");
  const jpg = file([
    0xff, 0xd8, 0xff, 0xe1, 0, 5, 0xff, 0xc0, 0, 0xff, 0xc2, 0, 11, 8, 0, 9, 0,
    12, 1, 1, 0x11, 0,
  ]);
  assert.deepEqual(await openImage(jpg), {
    format: "JPEG",
    bitmap: { width: 9, height: 12 },
  });
  assert.equal((await openImage(gif())).format, "GIF");
  assert.deepEqual(types, ["image/png", "image/jpeg", "image/gif"]);
});

test("oversize, out-of-frame, truncated and non-raster headers do not reach the browser decoder", async (t) => {
  let decodes = 0;
  browser(t, "createImageBitmap", () => decodes++);
  for (const input of [
    png(0),
    png(8193, 1),
    png(5000, 5000),
    gif(13),
    gif(0),
    file([]),
    file([255, 216, 255]),
    file([255, 216, 255, 224, 0, 1]),
    file("<svg></svg>"),
  ])
    await assert.rejects(openImage(input));
  await assert.rejects(openImage({ size: 16 * 1024 ** 2 + 1 }), /File size/);
  assert.equal(decodes, 0);
});

test("mismatched decoded dimensions release the bitmap", async (t) => {
  let closed = false;
  browser(t, "createImageBitmap", async () => ({
    width: 12,
    height: 10,
    close() {
      closed = true;
    },
  }));
  await assert.rejects(openImage(png()), /dimensions/);
  assert.ok(closed);
});

test("crop in either direction, inclusive edges and proportional defaults", () => {
  const a = { x: 12, y: 9 },
    b = { x: 2, y: 1 };
  assert.deepEqual(selection(a, b), { ...b, width: 10, height: 8 });
  assert.deepEqual(selection(a, b), selection(b, a));
  assert.equal(validCrop(size, selection(a, b)), true);
  assert.equal(validCrop(size, selection(a, a)), false);
  assert.deepEqual(fit(size), size);
  assert.deepEqual(fit({ width: 8000, height: 2000 }), {
    width: 4096,
    height: 1024,
  });
  assert.deepEqual(fit({ width: 1, height: 8192 }), { width: 1, height: 4096 });
  assert.ok(validSize({ width: 4096, height: 4096 }));
});

test("either copy axis can drive the locked proportion, without bypassing output limits", () => {
  assert.deepEqual(proportional(size, "width", 8), { width: 8, height: 6 });
  assert.deepEqual(proportional(size, "height", 5), { width: 7, height: 5 });
  assert.equal(validSize(proportional(size, "height", 4096)), false);
});

const plan = {
  crop: { x: 1, y: 3, width: 8, height: 6 },
  size: { width: 4, height: 3 },
  format: "JPEG",
  quality: 85,
};
test("invalid settings fail before any allocation", async () => {
  for (const n of [NaN, 0, 1.5, -1, Infinity, 4097]) {
    await assert.rejects(
      makeCopy(size, { ...plan, crop: { ...plan.crop, width: n } }),
      /Invalid settings/,
    );
    await assert.rejects(
      makeCopy(size, { ...plan, size: { ...size, height: n } }),
      /Invalid settings/,
    );
  }
  for (const patch of [
    { format: "GIF" },
    { quality: 101 },
    { crop: { ...plan.crop, x: -1 } },
    { crop: { ...plan.crop, y: 4 } },
  ])
    await assert.rejects(
      makeCopy(size, { ...plan, ...patch }),
      /Invalid settings/,
    );
});

test("isolate crop before resizing, matte only for JPEG, reject silent type fallback and release resources", async (t) => {
  const calls = [];
  const part = { close: () => calls.push("close") };
  browser(t, "createImageBitmap", async (...args) => {
    calls.push(["crop", ...args]);
    return part;
  });
  const ctx = {
    fillRect(...args) {
      calls.push([this.fillStyle, ...args]);
    },
    drawImage(...args) {
      calls.push(["draw", ...args]);
    },
  };
  const canvas = {
    getContext: () => ctx,
    toBlob(done, type, quality) {
      calls.push([type, quality, this.width, this.height]);
      done(new Blob(["synthetic"], { type }));
    },
  };
  browser(t, "document", {
    createElement: (tag) => {
      assert.equal(tag, "canvas");
      return canvas;
    },
  });
  const jpeg = await makeCopy(size, plan);
  assert.equal(jpeg.type, "image/jpeg");
  assert.deepEqual(calls, [
    ["white", 0, 0, 4, 3],
    ["crop", size, 1, 3, 8, 6],
    ["draw", part, 0, 0, 4, 3],
    "close",
    ["image/jpeg", 0.85, 4, 3],
  ]);
  calls.length = 0;
  const png = await makeCopy(size, {
    ...plan,
    format: "PNG",
    crop: { x: 0, y: 0, ...size },
  });
  assert.equal(png.type, "image/png");
  assert.deepEqual(calls, [
    ["draw", size, 0, 0, 4, 3],
    ["image/png", 0.85, 4, 3],
  ]);
  canvas.toBlob = (done) => done(png);
  await assert.rejects(makeCopy(size, plan), /Encoding failed/);
  assert.equal(canvas.width, 0);
  assert.equal(canvas.height, 0);
});
