// Bytes and pixel dimensions are independent limits. Do not rely on a file's
// name/type, or let the browser allocate a bitmap before checking the header.
const maxBytes = 16 * 1024 * 1024;
const maxPixels = 16_777_216;
const maxSide = 8192;
export const outputSide = 4096;
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };
export type Crop = Point & Size;
export type Source = { format: "PNG" | "JPEG" | "GIF"; bitmap: ImageBitmap };
export type Plan = {
  crop: Crop;
  size: Size;
  format: "PNG" | "JPEG";
  quality: number;
};

function within(n: number, min: number, max: number) {
  return Number.isInteger(n) && n >= min && n <= max;
}

// The first GIF frame can declare dimensions independent of the logical screen.
function gifHeader(data: DataView) {
  const width = data.getUint16(6, true),
    height = data.getUint16(8, true);
  const flags = data.getUint8(10);
  let pos = 13;
  if (flags & 0x80) pos += 3 * (2 << (flags & 7)); // global color table
  while (data.getUint8(pos) === 0x21) {
    pos += 2; // extension and label, then length-prefixed blocks
    while (data.getUint8(pos)) pos += 1 + data.getUint8(pos);
    pos++;
  }
  if (data.getUint8(pos++) !== 0x2c) return;
  const frame = {
    x: data.getUint16(pos, true),
    y: data.getUint16(pos + 2, true),
    width: data.getUint16(pos + 4, true),
    height: data.getUint16(pos + 6, true),
  };
  if (validCrop({ width, height }, frame))
    return { format: "GIF", width, height } as const;
}

function header(data: DataView) {
  const tag = data.getUint32(0);
  if (
    tag === 0x89504e47 &&
    data.getUint32(4) === 0x0d0a1a0a &&
    data.getUint32(8) === 13 &&
    data.getUint32(12) === 0x49484452
  ) {
    return {
      format: "PNG",
      width: data.getUint32(16),
      height: data.getUint32(20),
    } as const;
  }
  if (tag === 0x47494638 && [0x3761, 0x3961].includes(data.getUint16(4)))
    return gifHeader(data);
  if (data.getUint16(0) !== 0xffd8) return;
  // JPEG: skip length-prefixed segments, never search inside metadata or entropy data.
  let pos = 2;
  while (pos < data.byteLength && data.getUint8(pos++) === 0xff) {
    while (data.getUint8(pos) === 0xff) pos++;
    const marker = data.getUint8(pos++);
    if (marker === 0xda || marker === 0xd9) return;
    const length = data.getUint16(pos);
    if (length < 2 || pos + length > data.byteLength) return;
    if (marker >= 0xc0 && marker <= 0xc3) {
      if (length < 8) return;
      return {
        format: "JPEG",
        width: data.getUint16(pos + 5),
        height: data.getUint16(pos + 3),
      } as const;
    }
    pos += length;
  }
}

export async function openImage(file: Blob): Promise<Source> {
  if (!within(file.size, 1, maxBytes)) throw Error("File size");
  const data = await file.arrayBuffer();
  const meta = header(new DataView(data));
  if (
    !meta ||
    !within(meta.width, 1, maxSide) ||
    !within(meta.height, 1, maxSide) ||
    meta.width * meta.height > maxPixels
  )
    throw Error("Image dimensions or type");
  const { format, width, height } = meta;
  const bitmap = await createImageBitmap(
    new Blob([data], { type: `image/${format.toLowerCase()}` }),
  );
  // Orientation metadata may swap the axes. Use displayed coordinates throughout.
  if (
    !(bitmap.width === width && bitmap.height === height) &&
    !(bitmap.width === height && bitmap.height === width)
  ) {
    bitmap.close();
    throw Error("Unexpected dimensions");
  }
  return { format, bitmap };
}

export function fit({ width, height }: Size, limit = outputSide): Size {
  const scale = Math.min(1, limit / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function proportional(
  crop: Size,
  axis: keyof Size,
  value: number,
): Size {
  const other = axis === "width" ? "height" : "width";
  const linked = Math.max(1, Math.round((value * crop[other]) / crop[axis]));
  return axis === "width"
    ? { width: value, height: linked }
    : { width: linked, height: value };
}

export function selection(a: Point, b: Point): Crop {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

export function validCrop(source: Size, crop: Crop) {
  return (
    within(crop.x, 0, source.width - 1) &&
    within(crop.y, 0, source.height - 1) &&
    within(crop.width, 1, source.width - crop.x) &&
    within(crop.height, 1, source.height - crop.y)
  );
}

export function validSize(size: Size) {
  return (
    within(size.width, 1, outputSide) && within(size.height, 1, outputSide)
  );
}

// Re-encode only pixels, not the original file or its metadata.
export async function makeCopy(
  bitmap: ImageBitmap,
  { crop, size, format, quality }: Plan,
) {
  if (
    !validCrop(bitmap, crop) ||
    !validSize(size) ||
    !["PNG", "JPEG"].includes(format) ||
    !within(quality, 1, 100)
  )
    throw Error("Invalid settings");
  const canvas = document.createElement("canvas");
  const { width, height } = size;
  const type = format === "JPEG" ? "image/jpeg" : "image/png";
  try {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Canvas unavailable");
    if (format === "JPEG") {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingQuality = "high";
    // Isolate the selected rectangle before interpolation. Some canvas filters
    // sample outside a drawImage source rectangle when resizing.
    const part =
      crop.width === bitmap.width && crop.height === bitmap.height
        ? bitmap
        : await createImageBitmap(
            bitmap,
            crop.x,
            crop.y,
            crop.width,
            crop.height,
          );
    try {
      ctx.drawImage(part, 0, 0, width, height);
    } finally {
      if (part !== bitmap) part.close();
    }
    const blob = await new Promise<Blob | null>((done) =>
      canvas.toBlob(done, type, quality / 100),
    );
    if (!blob?.size || blob.type !== type) throw Error("Encoding failed");
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
