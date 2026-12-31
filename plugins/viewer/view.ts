export type View = { yaw: number; pitch: number; zoom: number };
export const home: View = { yaw: 35, pitch: 26, zoom: 1 };
export function turn(view: View, dx: number, dy: number): View {
  return {
    ...view,
    yaw: (view.yaw - dx) % 360,
    pitch: (view.pitch + dy) % 360,
  };
}
export function magnify(view: View, factor: number): View {
  return { ...view, zoom: Math.max(0.25, Math.min(12, view.zoom * factor)) };
}
export function keyView(view: View, key: string) {
  switch (key) {
    case "ArrowLeft":
      return turn(view, -15, 0);
    case "ArrowRight":
      return turn(view, 15, 0);
    case "ArrowUp":
      return turn(view, 0, -15);
    case "ArrowDown":
      return turn(view, 0, 15);
    case "+":
    case "=":
      return magnify(view, 1.25);
    case "-":
      return magnify(view, 0.8);
    case "Home":
      return home;
  }
}

// Orthographic, Z-up. Front looks along +Y; a larger depth is nearer.
export function project(src: Float32Array, dst: Float32Array, view: View) {
  const a = (view.yaw * Math.PI) / 180,
    b = (view.pitch * Math.PI) / 180;
  const ca = Math.cos(a),
    sa = Math.sin(a),
    cb = Math.cos(b),
    sb = Math.sin(b);
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i],
      y = src[i + 1],
      z = src[i + 2];
    const back = y * ca - x * sa;
    dst[i] = x * ca + y * sa;
    dst[i + 1] = -z * cb - back * sb;
    dst[i + 2] = z * sb - back * cb;
  }
}

type Frame = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  depth: Float32Array;
};

// Flat, two-sided lighting with interpolated depth at each pixel. Do not
// depend on winding, file normals, draw order or access to a WebGL device.
export function raster(
  points: Float32Array,
  zoom: number,
  { width, height, data, depth }: Frame,
) {
  data.fill(0);
  depth.fill(-Infinity);
  const scale = 0.47 * Math.min(width, height) * zoom;
  const cx = (width - 1) / 2,
    cy = (height - 1) / 2;
  let budget = 16_000_000;
  for (let i = 0; i < points.length; i += 9) {
    const ax = points[i],
      ay = points[i + 1],
      az = points[i + 2];
    const ux = points[i + 3] - ax,
      uy = points[i + 4] - ay,
      uz = points[i + 5] - az;
    const vx = points[i + 6] - ax,
      vy = points[i + 7] - ay,
      vz = points[i + 8] - az;
    const nz = ux * vy - uy * vx;
    if (nz === 0) continue;
    const x0 = ax * scale + cx,
      y0 = ay * scale + cy;
    const left = Math.max(0, Math.ceil(x0 + scale * Math.min(0, ux, vx)));
    const right = Math.min(
      width - 1,
      Math.floor(x0 + scale * Math.max(0, ux, vx)),
    );
    const top = Math.max(0, Math.ceil(y0 + scale * Math.min(0, uy, vy)));
    const bottom = Math.min(
      height - 1,
      Math.floor(y0 + scale * Math.max(0, uy, vy)),
    );
    if (left > right || top > bottom) continue;
    budget -= (right - left + 1) * (bottom - top + 1);
    if (budget < 0) return false;
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz;
    const light = Math.max(
      0,
      (Math.sign(nz) * (-0.42 * nx - 0.55 * ny + 0.72 * nz)) /
        Math.sqrt(nx * nx + ny * ny + nz * nz),
    );
    const r = 39 + 137 * light,
      g = 93 + 133 * light,
      b = 143 + 112 * light;
    const inv = 1 / (scale * nz);
    for (let y = top; y <= bottom; y++) {
      let pixel = y * width + left;
      for (let x = left; x <= right; x++, pixel++) {
        const u = ((x - x0) * vy - (y - y0) * vx) * inv;
        if (u < -1e-7 || u > 1.0000001) continue;
        const v = ((y - y0) * ux - (x - x0) * uy) * inv;
        if (v < -1e-7 || u + v > 1.0000001) continue;
        const z = az + u * uz + v * vz;
        if (z <= depth[pixel]) continue;
        depth[pixel] = z;
        const offset = pixel * 4;
        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = 255;
      }
    }
  }
  return true;
}

// Reuse the buffers between gestures. Bound memory and retry dense views at
// lower resolution rather than letting a small file stall the entire page.
export function renderer(canvas: HTMLCanvasElement, positions: Float32Array) {
  const ctx = canvas.getContext("2d");
  const projected = new Float32Array(positions.length);
  let image: ImageData, depth: Float32Array;
  return (view: View, ratio: number) => {
    if (!ctx) return "Canvas unavailable in this browser.";
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return "";
    project(positions, projected, view);
    let resolution = Math.min(Math.max(1, ratio), 2, 1200 / Math.max(w, h));
    for (let attempt = 0; attempt < 3; attempt++, resolution /= 2) {
      const width = Math.max(1, Math.round(w * resolution)),
        height = Math.max(1, Math.round(h * resolution));
      if (!image || image.width !== width || image.height !== height) {
        image = ctx.createImageData(width, height);
        depth = new Float32Array(width * height);
      }
      if (
        raster(projected, view.zoom, { width, height, data: image.data, depth })
      ) {
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        ctx.putImageData(image, 0, 0);
        return "";
      }
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    return "View too dense. Zoom out or export a simpler mesh.";
  };
}
