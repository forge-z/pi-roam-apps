import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  fit,
  makeCopy,
  openImage,
  outputSide,
  proportional,
  selection,
  validCrop,
  validSize,
  type Crop,
  type Plan,
  type Point,
  type Size,
  type Source,
} from "./image.ts";
import css from "./web.module.css";

function bytes(n: number) {
  return n < 1024
    ? `${n} bytes`
    : n < 1024 ** 2
      ? `${(n / 1024).toFixed(1)} KiB`
      : `${(n / 1024 ** 2).toFixed(1)} MiB`;
}

export function Editor() {
  const [file, setFile] = useState<File>();
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      className={css.editor}
      onDragOver={(event) => {
        // The chooser is the only input. Don't pass a file drop to the chat.
        event.stopPropagation();
        event.preventDefault();
        event.dataTransfer.dropEffect = "none";
      }}
      onDrop={(event) => {
        event.stopPropagation();
        event.preventDefault();
      }}
    >
      <div className={css.row}>
        <h2>Local image</h2>
        {file && (
          <button type="button" onClick={() => setFile(undefined)}>
            Clear
          </button>
        )}
      </div>
      {file ? (
        <Load file={file} />
      ) : (
        <>
          <p>
            Inspect a picture, crop it and download a new copy. Files stay in
            this browser, outside the chat.
          </p>
          <input
            hidden
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/gif"
            onChange={(event) => {
              setFile(event.currentTarget.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <button
            type="button"
            className={css.primary}
            onClick={() => input.current?.click()}
          >
            Choose image
          </button>
          <p>
            PNG, JPEG or GIF · still images only. Up to 16 MiB, 16,777,216
            pixels and 8192 px per side.
          </p>
        </>
      )}
    </div>
  );
}

function Load({ file }: { file: File }) {
  const [source, setSource] = useState<Source | "error">();
  useEffect(() => {
    let disposed = false;
    let loaded: Source | undefined;
    void openImage(file).then(
      (result) => {
        if (disposed) result.bitmap.close();
        else {
          loaded = result;
          setSource(result);
        }
      },
      () => {
        if (!disposed) setSource("error");
      },
    );
    return () => {
      disposed = true;
      loaded?.bitmap.close();
    };
  }, [file]);
  if (!source) return <p role="status">Reading image…</p>;
  if (source === "error")
    return (
      <p role="alert">
        Cannot open this picture. Clear it and choose a PNG, JPEG or GIF up to
        16 MiB, 16,777,216 pixels and 8192 px per side. The browser must support
        ImageBitmap.
      </p>
    );
  return <Picture source={source} length={file.size} />;
}

function Preview({
  bitmap,
  crop,
  change,
}: {
  bitmap: ImageBitmap;
  crop: Crop;
  change: (next: Crop) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<Point | null>(null);
  const preview = fit(bitmap, 1024);
  useEffect(() => {
    const element = canvas.current!;
    element
      .getContext("2d")
      ?.drawImage(bitmap, 0, 0, element.width, element.height);
  }, [bitmap]);
  function point(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const axis = (delta: number, extent: number, pixels: number) =>
      Math.round(Math.min(1, Math.max(0, delta / extent)) * pixels);
    return {
      x: axis(event.clientX - rect.left, rect.width, bitmap.width),
      y: axis(event.clientY - rect.top, rect.height, bitmap.height),
    };
  }
  return (
    <div
      className={css.frame}
      style={{
        width: `min(100%, ${(40 * bitmap.width) / bitmap.height}vh)`,
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = point(event);
      }}
      onPointerMove={(event) => {
        if (
          !start.current ||
          !event.currentTarget.hasPointerCapture(event.pointerId)
        )
          return;
        const next = selection(start.current, point(event));
        if (validCrop(bitmap, next)) change(next);
      }}
      onLostPointerCapture={() => {
        start.current = null;
      }}
    >
      <canvas
        ref={canvas}
        {...preview}
        aria-label="Original with selected crop"
      />
      {validCrop(bitmap, crop) && (
        <span
          style={{
            left: `${(100 * crop.x) / bitmap.width}%`,
            top: `${(100 * crop.y) / bitmap.height}%`,
            width: `${(100 * crop.width) / bitmap.width}%`,
            height: `${(100 * crop.height) / bitmap.height}%`,
          }}
        />
      )}
    </div>
  );
}

function Pixels({
  label,
  value,
  min,
  max,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (n: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        required
        min={min}
        max={max}
        step="1"
        value={Number.isFinite(value) ? value : ""}
        onChange={(event) => change(event.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

function Picture({ source, length }: { source: Source; length: number }) {
  const { bitmap, format: original } = source;
  const { width, height } = bitmap;
  const full = { x: 0, y: 0, width, height };
  const square = Math.min(width, height);
  const [crop, setCrop] = useState(full);
  const [size, setSize] = useState(() => fit(bitmap));
  const [locked, setLocked] = useState(true);
  const [format, setFormat] = useState<Plan["format"]>(
    original === "JPEG" ? "JPEG" : "PNG",
  );
  const [quality, setQuality] = useState(90);
  const [result, setResult] = useState<Blob | "error" | "busy">();
  const busy = result === "busy";
  function select(next: Crop) {
    if (busy) return;
    setResult(undefined);
    setCrop(next);
    if (validCrop(bitmap, next)) setSize(fit(next));
  }
  function resize(axis: keyof Size, value: number) {
    setSize(
      locked && validCrop(bitmap, crop)
        ? proportional(crop, axis, value)
        : { ...size, [axis]: value },
    );
  }
  async function prepare() {
    setResult("busy");
    try {
      setResult(await makeCopy(bitmap, { crop, size, format, quality }));
    } catch {
      setResult("error");
    }
  }
  return (
    <>
      <strong>
        {original} · {width} × {height} px · {bytes(length)}
      </strong>
      {original !== "JPEG" && (
        <p>Only one still frame is used. Animation is not retained.</p>
      )}
      <Preview bitmap={bitmap} crop={crop} change={select} />
      <fieldset disabled={busy} onChange={() => setResult(undefined)}>
        <div className={css.row}>
          <h3>Crop</h3>
          <button
            type="button"
            onClick={() =>
              select({
                x: Math.floor((width - square) / 2),
                y: Math.floor((height - square) / 2),
                width: square,
                height: square,
              })
            }
          >
            Center square
          </button>
          <button type="button" onClick={() => select(full)}>
            Full image
          </button>
        </div>
        <p>
          Drag across the preview or enter pixels from the top left. Changing
          the crop resets the copy size.
        </p>
        <div className={css.fields}>
          <Pixels
            label="Left"
            value={crop.x}
            min={0}
            max={width - 1}
            change={(x) => select({ ...crop, x })}
          />
          <Pixels
            label="Top"
            value={crop.y}
            min={0}
            max={height - 1}
            change={(y) => select({ ...crop, y })}
          />
          <Pixels
            label="Crop width"
            value={crop.width}
            min={1}
            max={width}
            change={(width) => select({ ...crop, width })}
          />
          <Pixels
            label="Crop height"
            value={crop.height}
            min={1}
            max={height}
            change={(height) => select({ ...crop, height })}
          />
        </div>
        {!validCrop(bitmap, crop) && (
          <p role="alert">
            Enter whole pixels and keep the crop inside the picture.
          </p>
        )}
        <div className={css.row}>
          <h3>Copy</h3>
          <label>
            <input
              type="checkbox"
              checked={locked}
              onChange={(event) => {
                setLocked(event.currentTarget.checked);
                if (event.currentTarget.checked && validCrop(bitmap, crop))
                  setSize(fit(crop));
              }}
            />{" "}
            Keep proportions
          </label>
        </div>
        <div className={css.fields}>
          <Pixels
            label="Width"
            value={size.width}
            min={1}
            max={outputSide}
            change={(n) => resize("width", n)}
          />
          <Pixels
            label="Height"
            value={size.height}
            min={1}
            max={outputSide}
            change={(n) => resize("height", n)}
          />
          <label>
            Format
            <select
              value={format}
              onChange={(event) =>
                setFormat(event.currentTarget.value === "JPEG" ? "JPEG" : "PNG")
              }
            >
              <option>PNG</option>
              <option>JPEG</option>
            </select>
          </label>
        </div>
        <p>
          1–{outputSide} px per side. Larger crops are scaled to fit by default.
        </p>
        {format === "JPEG" && (
          <>
            <label>
              JPEG quality · {quality}%
              <input
                type="range"
                min={1}
                max={100}
                value={quality}
                onChange={(event) =>
                  setQuality(event.currentTarget.valueAsNumber)
                }
              />
            </label>
            <p>JPEG replaces transparency with white.</p>
          </>
        )}
        {!(result instanceof Blob) && (
          <button
            className={css.primary}
            type="button"
            disabled={!validCrop(bitmap, crop) || !validSize(size)}
            onClick={prepare}
          >
            {busy ? "Preparing…" : "Prepare copy"}
          </button>
        )}
      </fieldset>
      {result === "error" && (
        <p role="alert">Could not encode this copy. Try a smaller size.</p>
      )}
      {result instanceof Blob && <Download blob={result} />}
    </>
  );
}

function Download({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const href = URL.createObjectURL(blob);
    setUrl(href);
    return () => URL.revokeObjectURL(href);
  }, [blob]);
  const name =
    blob.type === "image/jpeg" ? "pi-image-copy.jpg" : "pi-image-copy.png";
  return url ? (
    <>
      <img src={url} alt="Prepared still copy" draggable={false} />
      <a className={css.primary} href={url} download={name} draggable={false}>
        Download {name} · {bytes(blob.size)}
      </a>
    </>
  ) : null;
}
