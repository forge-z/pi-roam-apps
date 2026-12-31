import { useState, useEffect, useRef, type ReactNode } from "react";
import type { PanelInput, PanelState, Request } from "./contract.ts";
import { fileFormat } from "./format.ts";
import { Sheet } from "./sheet.tsx";
import { cellAt, paragraphAt, slideAt, type Position } from "./shortcuts.ts";
import css from "./web.module.css";
type Format = Request["format"];
const formats = ["xlsx", "docx", "pptx"] as const;
const label = { xlsx: "Spreadsheet", docx: "Document", pptx: "Presentation" };
const pageLabel = { xlsx: "Sheet", docx: "Section", pptx: "Slide" };
const short = (name: string) =>
  name.replace(
    /^([0-9a-f-]{8,36})-/i,
    (_, id: string) => id.slice(0, 6) + " · ",
  );
function Preview({
  text,
  format,
  pick,
  busy,
}: {
  text: string;
  format: Format;
  pick?: (p: Position) => void;
  busy: boolean;
}) {
  const lines = text.split("\n");
  function shortcut(pos: Position | undefined, content: ReactNode) {
    if (!pick || !pos) return content;
    const label =
      format === "xlsx" ? `Read ${pos.first} ${pos.second}` : undefined;
    return (
      <button disabled={busy} aria-label={label} onClick={() => pick(pos)}>
        {content}
      </button>
    );
  }
  return (
    <div className={css.preview}>
      {lines.slice(0, 220).map((line, i) => {
        const slide = pick && format === "pptx" && slideAt(line);
        if (slide)
          return (
            <h4 key={i}>
              {shortcut(slide, `Slide ${slide.first} · Read shape 1`)}
            </h4>
          );
        if (line.startsWith("==="))
          return <h4 key={i}>{line.replace(/===/g, "").trim()}</h4>;
        const clean = line.replace(/^\[\/[^\n]*?\]\]\s?/, "");
        if (format === "xlsx")
          return (
            <div className={css.row} key={i}>
              {clean.split("\t").map((part, j) => {
                const at = part.indexOf("=");
                if (at <= 0) return <div key={j}>{part}</div>;
                return (
                  <div key={j}>
                    {shortcut(
                      pick && cellAt(line, part),
                      <>
                        <small>{part.slice(0, at)}</small>
                        {part.slice(at + 1)}
                      </>,
                    )}
                  </div>
                );
              })}
            </div>
          );
        const para = pick && format === "docx" && paragraphAt(line);
        if (para)
          return (
            <p key={i}>
              {shortcut(para, `Read paragraph ${para.first} · run 1`)} {clean}
            </p>
          );
        return <p key={i}>{clean}</p>;
      })}
      {lines.length > 220 && <small>Preview limited to 220 lines</small>}
    </div>
  );
}
export function Editor({
  send,
}: {
  send: (input: PanelInput) => Promise<PanelState>;
}) {
  const rpc = useRef(send);
  rpc.current = send;
  const [state, set] = useState<PanelState>(),
    [files, list] = useState<string[]>([]),
    [busy, wait] = useState(false),
    [message, say] = useState("Opening Office…");
  const [visual, picture] = useState<{
    data: string;
    page: number;
    pages: number;
    warning: string;
  }>();
  const [table, display] = useState<PanelState["grid"]>();
  const [nativeWidth, size] = useState(0);
  const [zoom, magnify] = useState(0);
  const form = useRef<HTMLFieldSetElement>(null);
  const focus = useRef(false);
  const [preview, show] = useState<{ content: string; warning: string }>(),
    [creating, create] = useState<Format>(),
    [selected, move] = useState<Position>(),
    [value, write] = useState(""),
    [source, load] = useState<{ target: string; original: string }>();
  const live = useRef(true),
    locked = useRef(false),
    current = useRef<PanelState | undefined>(undefined);
  const format = creating ?? fileFormat(state?.active ?? "");
  const { target: loaded, original = "" } = source ?? {};
  const dirty = creating ? !!value : !!loaded && value !== original;
  function discard() {
    return !dirty || confirm("Discard your unsaved changes?");
  }
  function discardButton(
    text: string,
    action: () => void,
    disabled?: boolean,
    key?: Format,
  ) {
    return (
      <button
        key={key}
        disabled={disabled}
        onClick={() => {
          if (discard()) action();
        }}
      >
        {text}
      </button>
    );
  }
  function clearField() {
    write("");
    load(undefined);
  }
  function reset(next?: Format) {
    clearField();
    create(next);
    move(undefined);
  }
  function clearDocument() {
    reset();
    show(undefined);
    display(undefined);
    picture(undefined);
    magnify(0);
  }
  async function call(input: PanelInput, quiet = false) {
    if (locked.current) {
      if (!quiet) say("Please try again after refresh.");
      return;
    }
    locked.current = true;
    if (!quiet) wait(true);
    if (input.action === "field") {
      clearField();
      focus.current = true;
    }
    try {
      let r = await rpc.current(input);
      if (!live.current) return;
      const prev = current.current;
      if (r.files) list(r.files);
      const refresh = input.action === "list";
      if (quiet && prev?.revision === r.revision) return;
      if (
        r.active &&
        (prev?.revision !== r.revision || refresh) &&
        r.content === undefined
      ) {
        if (!busy) wait(true);
        const { active, revision, status } = r;
        r = await rpc.current({ action: "open", file: active, revision });
        if (!live.current) return;
        if (
          r.revision === revision &&
          r.content !== undefined &&
          status !== "Ready"
        )
          r = { ...r, status };
      }
      // A follow-up open can observe new bytes or a different tab's selection.
      // Never bind an old field, draft or picture to its revision.
      const changed =
        prev?.revision !== r.revision || prev?.active !== r.active;
      if (changed || (refresh && r.active && r.content === undefined))
        clearDocument();
      const { download, content, field, image, pages, grid, ...meta } = r;
      const warning = r.warning ?? "";
      if (input.action === "grid" && !changed) {
        picture(undefined);
        display(grid);
      }
      if (input.action === "visual" && !changed) {
        display(undefined);
        if (image && pages) {
          const page = input.page ?? 1;
          picture({ data: image.data, page, pages, warning });
          magnify(0);
        } else picture(undefined);
      }
      current.current = meta;
      set(meta);
      say(
        input.action === "visual" && !image
          ? "Visual preview unavailable. Showing text instead."
          : input.action === "grid" && !grid
            ? "Table preview unavailable. Refresh or use the text preview."
            : r.status,
      );
      if (content !== undefined) show({ content, warning });
      if (!changed && field !== undefined && input.target && r.taken) {
        write(field);
        load({ target: input.target, original: field });
      }
      if (!changed && download) {
        const url = URL.createObjectURL(new Blob([new Uint8Array(download)]));
        const link = document.createElement("a");
        link.href = url;
        link.download = r.active;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      if (live.current) {
        set(undefined);
        current.current = undefined;
        list([]);
        clearDocument();
        say(
          "Unavailable. Check access to this private session and This device.",
        );
      }
    } finally {
      locked.current = false;
      if (live.current) wait(false);
    }
  }
  useEffect(() => {
    live.current = true;
    void call({ action: "list" });
    const timer = setInterval(() => {
      if (!document.hidden) void call({ action: "list" }, true);
    }, 5000);
    return () => {
      live.current = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (!busy && focus.current) {
      focus.current = false;
      form.current?.scrollIntoView({ block: "nearest" });
    }
  }, [busy, loaded]);
  const active = state?.active ?? "",
    taken = !!state?.taken;
  function fieldPath({ first, second }: Position) {
    if (format === "xlsx") return `/${first}/${second}`;
    if (format === "docx") return `/body/p[${first}]/r[${second}]`;
    return `/slide[${first}]/shape[${second}]`;
  }
  const position =
    selected ??
    (format === "xlsx"
      ? { first: "Sheet1", second: "A1" }
      : { first: "1", second: "1" });
  const target = fieldPath(position);
  const act = (action: PanelInput["action"], extra: Partial<PanelInput> = {}) =>
    void call({ action, revision: state?.revision, ...extra });
  function goTo(page: number) {
    act("visual", { page });
  }
  function zoomButton(text: string, next: number, label?: string) {
    return (
      <button
        aria-label={label}
        disabled={next < 0 || next > 4}
        onClick={() => magnify(next)}
      >
        {text}
      </button>
    );
  }
  function pick(pos: Position) {
    if (!taken || busy || locked.current || creating || !format || !discard())
      return;
    move(pos);
    act("field", { target: fieldPath(pos) });
  }
  function coordinate(label: string, key: keyof Position, maxLength?: number) {
    const constraints = maxLength
      ? { maxLength }
      : { type: "number", min: "1" };
    return (
      <label>
        {label}
        <input
          {...constraints}
          value={position[key]}
          onChange={(e) => {
            const next = e.target.value;
            if (!discard()) return;
            clearField();
            const cell = format === "xlsx" && key === "second";
            move((at = position) => ({
              ...at,
              [key]: cell ? next.toUpperCase() : next,
            }));
          }}
        />
      </label>
    );
  }
  function save() {
    if (!format) return;
    const change =
      creating && format !== "xlsx" ? { value } : { target, value };
    const request: Request = {
      action: creating ? "create" : "edit",
      format,
      ...(creating ? {} : { file: active }),
      changes: [change],
    };
    act("save", { request });
  }
  return (
    <section className={css.desk} aria-label="Office">
      <div className={css.head}>
        <strong>Office</strong>
        <span>{taken ? "You have control" : state ? "Agent control" : ""}</span>
        <button
          disabled={busy || !state}
          onClick={() => {
            if (
              !taken ||
              !dirty ||
              confirm("Discard your unsaved field and return control?")
            )
              act(taken ? "release" : "take");
          }}
        >
          {taken ? "Give control back" : "Take control"}
        </button>
      </div>
      {files.length >= 200 && (
        <small>
          The file picker is limited to the first 200 files by name.
        </small>
      )}
      <div className={css.actions}>
        <select
          disabled={busy || !taken}
          aria-label="Session files"
          value={creating ? "" : active}
          onChange={(e) => {
            if (e.target.value && discard())
              act("open", { file: e.target.value });
          }}
        >
          <option value="" disabled>
            Session files
          </option>
          {[...new Set([active, ...files])].filter(Boolean).map((f) => (
            <option value={f} key={f}>
              {short(f)}
            </option>
          ))}
        </select>
        {discardButton("Refresh", () => act("list"), busy)}
        {active && !creating && (
          <button disabled={busy} onClick={() => act("download")}>
            Download
          </button>
        )}
      </div>
      {taken && (
        <div className={css.actions}>
          <label className={css.upload}>
            Upload
            <input
              aria-label="Upload Office file"
              type="file"
              disabled={busy}
              accept=".xlsx,.docx,.pptx"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f || !discard()) return;
                if (f.size > 8388608 || !fileFormat(f.name)) {
                  say("Choose an XLSX, DOCX or PPTX up to 8 MiB.");
                  return;
                }
                if (
                  !confirm(
                    "Add this file to session uploads? Agents with access can read it.",
                  )
                )
                  return;
                try {
                  act("upload", {
                    file: f.name,
                    upload: new Uint8Array(await f.arrayBuffer()),
                  });
                } catch {
                  say("File unavailable");
                }
              }}
            />
          </label>
          {formats.map((f) =>
            discardButton(`+ ${label[f]}`, () => reset(f), busy, f),
          )}
        </div>
      )}
      <small role="status">{busy ? "Working…" : message}</small>
      {format && taken && (
        <fieldset ref={form} disabled={busy}>
          <legend>
            {creating ? "New " + label[creating] : `Edit ${label[format]}`}
          </legend>
          {format === "xlsx" ? (
            <div className={css.fields}>
              {!creating && coordinate("Sheet", "first", 31)}
              {coordinate("Cell", "second", 10)}
            </div>
          ) : (
            !creating && (
              <div className={css.fields}>
                {coordinate(format === "docx" ? "Paragraph" : "Slide", "first")}
                {coordinate(format === "docx" ? "Text run" : "Shape", "second")}
              </div>
            )
          )}
          {!creating &&
            discardButton("Read field", () => act("field", { target }))}
          {(creating || loaded === target) && (
            <>
              {!creating && (
                <div className={css.original}>
                  <small>Original · {target}</small>
                  <p>{original || "(empty)"}</p>
                </div>
              )}
              <label>
                {creating === "pptx"
                  ? "Slide title"
                  : format === "xlsx"
                    ? "Cell value"
                    : "Text"}
                <textarea
                  rows={2}
                  maxLength={500}
                  value={value}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              {!creating && dirty && (
                <button onClick={() => write(original)}>Undo edit</button>
              )}
              <button disabled={!value.trim() || !dirty} onClick={save}>
                {creating ? "Create" : "Save a copy"}
              </button>
            </>
          )}
          {creating && discardButton("Cancel", reset)}
        </fieldset>
      )}
      {creating ? null : active && format ? (
        <>
          <div className={css.actions}>
            {format === "xlsx" && (
              <button
                disabled={busy}
                aria-pressed={!!table}
                onClick={() => (table ? display(undefined) : act("grid"))}
              >
                {table ? "Show text" : "Table preview"}
              </button>
            )}
            <button
              disabled={busy}
              aria-pressed={!!visual}
              onClick={() => (visual ? picture(undefined) : goTo(1))}
            >
              {visual ? "Show text" : "Visual preview"}
            </button>
            {visual ? (
              <>
                <button
                  disabled={busy || visual.page === 1}
                  onClick={() => goTo(visual.page - 1)}
                >
                  Previous
                </button>
                <span>
                  {pageLabel[format]} {visual.page} / {visual.pages}
                </span>
                <button
                  disabled={busy || visual.page >= visual.pages}
                  onClick={() => goTo(visual.page + 1)}
                >
                  Next
                </button>
                <select
                  aria-label="Go to page"
                  disabled={busy}
                  value={visual.page}
                  onChange={(e) => goTo(Number(e.target.value))}
                >
                  {Array.from(
                    { length: Math.min(visual.pages, 200) },
                    (_, i) => (
                      <option value={i + 1} key={i}>
                        Go to {i + 1}
                      </option>
                    ),
                  )}
                </select>
                {zoomButton(zoom ? "Fit" : "Actual size", zoom ? 0 : 1)}
                {zoomButton("+", zoom < 2 ? 2 : zoom + 1, "Zoom in")}
                {zoomButton("−", zoom - 1, "Zoom out")}
                {taken && format === "pptx" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      pick({ first: String(visual.page), second: "1" })
                    }
                  >
                    Read slide {visual.page} · shape 1
                  </button>
                )}
              </>
            ) : (
              <strong>{table ? "Table preview" : "Text preview"}</strong>
            )}
          </div>
          {table ? (
            <Sheet
              key={table.sheet}
              grid={table}
              busy={busy}
              select={(sheet) => act("grid", { sheet })}
            />
          ) : visual ? (
            <div className={css.picture} key={visual.page}>
              <img
                onLoad={(e) => size(e.currentTarget.naturalWidth)}
                alt={`${label[format]} preview ${visual.page}`}
                src={`data:image/png;base64,${visual.data}`}
                style={{
                  maxWidth: zoom ? "none" : "100%",
                  width: zoom >= 2 && nativeWidth ? nativeWidth * zoom : "auto",
                }}
              />
            </div>
          ) : (
            <Preview
              text={preview?.content ?? ""}
              format={format}
              busy={busy}
              pick={taken ? pick : undefined}
            />
          )}
          <small>{visual?.warning ?? preview?.warning ?? ""}</small>
        </>
      ) : (
        <p>
          Take control to upload a trusted Office file, open a session
          attachment or create a new file. The agent can also open a document
          here.
        </p>
      )}
    </section>
  );
}
