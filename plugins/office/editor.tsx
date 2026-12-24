import { useState, useEffect, useRef } from "react";
import type { PanelInput, PanelState, Request } from "./contract.ts";
import { fileFormat } from "./format.ts";
import css from "./web.module.css";
type Format = Request["format"];
const formats = ["xlsx", "docx", "pptx"] as const;
const label = { xlsx: "Spreadsheet", docx: "Document", pptx: "Presentation" };
const short = (name: string) =>
  name.replace(
    /^([0-9a-f-]{8,36})-/i,
    (_, id: string) => id.slice(0, 6) + " · ",
  );
function Preview({ text, format }: { text: string; format: Format }) {
  return (
    <div className={css.preview}>
      {text
        .split("\n")
        .slice(0, 220)
        .map((line, i) => {
          if (line.startsWith("==="))
            return <h4 key={i}>{line.replace(/===/g, "").trim()}</h4>;
          const clean = line.replace(/^\[\/[^\n]*?\]\]\s?/, "");
          if (format === "xlsx")
            return (
              <div className={css.row} key={i}>
                {clean.split("\t").map((part, j) => {
                  const at = part.indexOf("=");
                  return (
                    <div key={j}>
                      {at > 0 ? (
                        <>
                          <small>{part.slice(0, at)}</small>
                          {part.slice(at + 1)}
                        </>
                      ) : (
                        part
                      )}
                    </div>
                  );
                })}
              </div>
            );
          return <p key={i}>{clean}</p>;
        })}
      {text.split("\n").length > 220 && (
        <small>Preview limited to 220 lines</small>
      )}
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
  const [zoom, magnify] = useState(false);
  const [preview, show] = useState(""),
    [warning, warn] = useState(""),
    [creating, create] = useState<Format>(),
    [first, a] = useState("1"),
    [second, b] = useState("1"),
    [sheet, tab] = useState("Sheet1"),
    [cell, address] = useState("A1"),
    [value, write] = useState(""),
    [loaded, load] = useState("");
  const live = useRef(true),
    locked = useRef(false),
    current = useRef<PanelState | undefined>(undefined);
  const format = creating ?? fileFormat(state?.active ?? "");
  function reset() {
    write("");
    load("");
    create(undefined);
    a("1");
    b("1");
    tab("Sheet1");
    address("A1");
  }
  async function call(input: PanelInput, quiet = false) {
    if (locked.current) {
      if (!quiet) say("Please try again after refresh.");
      return;
    }
    locked.current = true;
    if (!quiet) wait(true);
    try {
      let r = await rpc.current(input);
      if (!live.current) return;
      const prev = current.current;
      if (r.files) list(r.files);
      const changed = prev?.revision !== r.revision;
      if (quiet && !changed) return;
      if (changed) {
        reset();
        show("");
        picture(undefined);
        magnify(false);
        warn("");
      }
      if (
        r.active &&
        (changed || (!quiet && input.action === "list")) &&
        r.content === undefined
      ) {
        if (!busy) wait(true);
        const read = await rpc.current({
          action: "open",
          file: r.active,
          revision: r.revision,
        });
        if (!live.current) return;
        if (read.revision === r.revision && read.content !== undefined)
          r = {
            ...read,
            status: r.status === "Ready" ? read.status : r.status,
          };
        else r = read;
      }
      if (!live.current) return;
      const { download, content, field, image, pages, ...meta } = r;
      if (input.action === "visual") {
        if (image && pages) {
          picture({
            data: image.data,
            page: input.page ?? 1,
            pages,
            warning: r.warning ?? "",
          });
          magnify(false);
        } else {
          picture(undefined);
          say("Visual preview unavailable. Showing text instead.");
        }
      }
      current.current = meta;
      set(meta);
      say(r.status);
      if (content !== undefined) {
        show(content);
        warn(r.warning ?? "");
      }
      if (field !== undefined && input.target) {
        write(field);
        load(input.target);
      }
      if (download) {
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
        show("");
        picture(undefined);
        magnify(false);
        warn("");
        reset();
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
  const active = state?.active ?? "",
    taken = !!state?.taken;
  const target =
    format === "xlsx"
      ? `/${creating ? "Sheet1" : sheet}/${cell}`
      : format === "docx"
        ? `/body/p[${first}]/r[${second}]`
        : `/slide[${first}]/shape[${second}]`;
  const act = (action: PanelInput["action"], extra: Partial<PanelInput> = {}) =>
    void call({ action, revision: state?.revision, ...extra });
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
              !value ||
              confirm("Discard your unsaved field and return control?")
            )
              act(taken ? "release" : "take");
          }}
        >
          {taken ? "Give control back" : "Take control"}
        </button>
      </div>
      <div className={css.actions}>
        <select
          disabled={busy || !taken}
          aria-label="Session files"
          value={creating ? "" : active}
          onChange={(e) => {
            if (e.target.value) act("open", { file: e.target.value });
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
        <button disabled={busy} onClick={() => act("list")}>
          Refresh
        </button>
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
                if (!f) return;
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
          {formats.map((f) => (
            <button
              key={f}
              disabled={busy}
              onClick={() => {
                reset();
                create(f);
              }}
            >
              + {label[f]}
            </button>
          ))}
        </div>
      )}
      <small role="status">{busy ? "Working…" : message}</small>
      {format && taken && (
        <fieldset
          disabled={busy}
          onChangeCapture={(e) => {
            if ((e.target as HTMLElement).tagName === "INPUT") {
              load("");
              write("");
            }
          }}
        >
          <legend>
            {creating ? "New " + label[creating] : `Edit ${label[format]}`}
          </legend>
          {format === "xlsx" ? (
            <div className={css.fields}>
              {!creating && (
                <label>
                  Sheet
                  <input
                    maxLength={31}
                    value={sheet}
                    onChange={(e) => tab(e.target.value)}
                  />
                </label>
              )}
              <label>
                Cell
                <input
                  maxLength={10}
                  value={cell}
                  onChange={(e) => address(e.target.value.toUpperCase())}
                />
              </label>
            </div>
          ) : (
            !creating && (
              <div className={css.fields}>
                <label>
                  {format === "docx" ? "Paragraph" : "Slide"}
                  <input
                    type="number"
                    min="1"
                    value={first}
                    onChange={(e) => a(e.target.value)}
                  />
                </label>
                <label>
                  {format === "docx" ? "Text run" : "Shape"}
                  <input
                    type="number"
                    min="1"
                    value={second}
                    onChange={(e) => b(e.target.value)}
                  />
                </label>
              </div>
            )
          )}
          {!creating && (
            <button onClick={() => act("field", { target })}>Read field</button>
          )}
          {(creating || loaded === target) && (
            <>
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
              <button disabled={!value.trim()} onClick={save}>
                {creating ? "Create" : "Save a copy"}
              </button>
            </>
          )}
          {creating && <button onClick={reset}>Cancel</button>}
        </fieldset>
      )}
      {creating ? null : active && format ? (
        <>
          <div className={css.actions}>
            <button
              disabled={busy}
              aria-pressed={!!visual}
              onClick={() =>
                visual ? picture(undefined) : act("visual", { page: 1 })
              }
            >
              {visual ? "Show text" : "Visual preview"}
            </button>
            {visual ? (
              <>
                <button
                  disabled={busy || visual.page === 1}
                  onClick={() => act("visual", { page: visual.page - 1 })}
                >
                  Previous
                </button>
                <span>
                  {format === "xlsx"
                    ? "Sheet"
                    : format === "pptx"
                      ? "Slide"
                      : "Section"}{" "}
                  {visual.page} / {visual.pages}
                </span>
                <button
                  disabled={busy || visual.page >= visual.pages}
                  onClick={() => act("visual", { page: visual.page + 1 })}
                >
                  Next
                </button>
                <button onClick={() => magnify(!zoom)}>
                  {zoom ? "Fit" : "Actual size"}
                </button>
              </>
            ) : (
              <strong>Text preview</strong>
            )}
          </div>
          {visual ? (
            <div className={css.picture}>
              <img
                alt={`${label[format]} preview ${visual.page}`}
                src={`data:image/png;base64,${visual.data}`}
                style={{ maxWidth: zoom ? "none" : "100%" }}
              />
            </div>
          ) : (
            <Preview text={preview} format={format} />
          )}
          <small>{visual?.warning ?? warning}</small>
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
