import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { ModelError, type Mesh } from "./geometry.ts";
import { load } from "./mesh.ts";
import { example } from "./sample.ts";
import { home, keyView, magnify, renderer, turn } from "./view.ts";
import css from "./web.module.css";

function Preview({ mesh }: { mesh: Mesh }) {
  const [view, setView] = useState(home);
  const [error, setError] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const hint = useId();
  const current = useRef(view);
  const render = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const element = canvas.current!;
    const draw = renderer(element, mesh.positions);
    let frame = 0;
    const request = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          try {
            setError(draw(current.current, window.devicePixelRatio));
          } catch {
            setError("Could not draw this model.");
          }
        });
    };
    render.current = request;
    const resize = new ResizeObserver(request);
    resize.observe(element);
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY) return;
      event.preventDefault();
      setView((v) => magnify(v, event.deltaY > 0 ? 1 / 1.1 : 1.1));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      element.removeEventListener("wheel", wheel);
    };
  }, [mesh]);
  useLayoutEffect(() => {
    current.current = view;
    render.current();
  }, [view]);
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0 || pointers.current.size === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function stop(e: PointerEvent<HTMLCanvasElement>) {
    pointers.current.delete(e.pointerId);
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const points = pointers.current;
    const last = points.get(e.pointerId);
    if (!last) return;
    const x = e.clientX,
      y = e.clientY;
    points.set(e.pointerId, { x, y });
    if (points.size === 1) {
      setView((v) => turn(v, (x - last.x) * 0.6, (y - last.y) * 0.6));
    } else {
      for (const [id, p] of points)
        if (id !== e.pointerId) {
          const factor =
            Math.max(4, Math.hypot(x - p.x, y - p.y)) /
            Math.max(4, Math.hypot(last.x - p.x, last.y - p.y));
          setView((v) => magnify(v, factor));
        }
    }
  }
  const zoom = Math.round(view.zoom * 100);
  const angles = `Yaw ${Math.round(view.yaw)}° · Tilt ${Math.round(view.pitch)}°`;
  return (
    <>
      <div className={css.stage}>
        <canvas
          ref={canvas}
          tabIndex={0}
          role="img"
          aria-label={`${mesh.format} 3D preview at ${zoom}%. ${angles}`}
          aria-describedby={hint}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={stop}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const next = keyView(view, e.key);
            if (!next) return;
            e.preventDefault();
            e.stopPropagation();
            setView(next);
          }}
        />
        <span aria-hidden="true" className={css.badge}>
          {angles}
        </span>
        {error && (
          <span className={css.error} role="alert">
            {error}
          </span>
        )}
      </div>
      <div className={css.row} role="group" aria-label="Zoom and reset">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => setView(magnify(view, 0.8))}
        >
          −
        </button>
        <span>{zoom}%</span>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => setView(magnify(view, 1.25))}
        >
          +
        </button>
        <button type="button" onClick={() => setView(home)}>
          Reset
        </button>
      </div>
      <div className={css.row} role="group" aria-label="Standard views">
        <button
          type="button"
          onClick={() => setView({ yaw: 0, pitch: 0, zoom: 1 })}
        >
          Front
        </button>
        <button
          type="button"
          onClick={() => setView({ yaw: 90, pitch: 0, zoom: 1 })}
        >
          Right
        </button>
        <button
          type="button"
          onClick={() => setView({ yaw: 0, pitch: 90, zoom: 1 })}
        >
          Top
        </button>
      </div>
      <div className={css.row} role="group" aria-label="Rotate">
        {[
          ["ArrowLeft", "left", "←"],
          ["ArrowRight", "right", "→"],
          ["ArrowUp", "up", "↑"],
          ["ArrowDown", "down", "↓"],
        ].map(([key, word, symbol]) => (
          <button
            type="button"
            key={key}
            aria-label={`Rotate ${word}`}
            title={`Rotate ${word}`}
            onClick={() => setView(keyView(view, key)!)}
          >
            {symbol}
          </button>
        ))}
      </div>
      <small id={hint}>
        Drag or use arrow keys to rotate. Pinch, scroll or press + / − to zoom.
        Home resets the view.
      </small>
    </>
  );
}

export function Panel() {
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [mesh, setMesh] = useState(example);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => () => pending.current?.abort(), []);
  function clear() {
    pending.current?.abort();
    setMesh(example);
    setMessage("");
    setBusy(false);
  }
  async function choose(file: File) {
    clear();
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    try {
      const next = await load(file, request.signal);
      if (!request.signal.aborted) setMesh(next);
    } catch (error) {
      if (!request.signal.aborted)
        setMessage(
          error instanceof ModelError
            ? error.message
            : "Could not read the local file.",
        );
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  return (
    <section
      className={css.box}
      aria-label="3D Viewer"
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className={css.row}>
        <input
          type="file"
          ref={input}
          hidden
          accept=".stl,.obj,.step,.stp"
          onChange={(e) => {
            e.stopPropagation();
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void choose(file);
          }}
        />
        <button
          type="button"
          className={css.primary}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          Choose model
        </button>
        {(mesh !== example || busy) && (
          <button type="button" onClick={clear}>
            {busy ? "Cancel" : "Clear"}
          </button>
        )}
      </div>
      <small>
        Local only · STL, OBJ or simple faceted STEP · 12 MiB max. Nothing is
        uploaded.
      </small>
      {message && <p role="alert">{message}</p>}
      <div role="status">
        {busy
          ? "Reading local model…"
          : `${mesh.format} · ${mesh.positions.length / 9} ${mesh.positions.length === 9 ? "triangle" : "triangles"}${mesh.skipped ? ` · ${mesh.skipped} degenerate skipped` : ""}`}
      </div>
      {!busy && (
        <>
          <Preview key={mesh === example ? "example" : "local"} mesh={mesh} />
          <small>
            XYZ size in file units:{" "}
            {mesh.size.map((n) => Number(n.toPrecision(5))).join(" × ")}.
            Preview only; verify dimensions in CAD.
          </small>
          {mesh.format === "Faceted STEP" && (
            <small>
              Single faceted shell only. No assembly placement, curves or unit
              conversion.
            </small>
          )}
        </>
      )}
    </section>
  );
}
