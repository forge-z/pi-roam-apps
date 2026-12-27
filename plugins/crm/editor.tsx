import { useEffect, useRef, useState } from "react";
import {
  stages,
  type Draft,
  type Entry,
  type Command,
  type Result,
  type Board,
} from "./contract.ts";
import {
  blank,
  change,
  closed,
  contactsCSV,
  draftOf,
  metrics,
} from "./core.ts";
import css from "./web.module.css";
const tabs = [
  "Pipeline",
  "Follow-ups",
  "Companies",
  "Contacts",
  "CSV",
] as const;
type Tab = (typeof tabs)[number];
const amount = (n: number) =>
  n.toLocaleString(undefined, { maximumFractionDigits: 2 });
function localDate() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function download(entries: Entry[]) {
  const url = URL.createObjectURL(
    new Blob([contactsCSV(entries)], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "contacts.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function Editor({
  send,
  first,
}: {
  first: Tab;
  send: (input: Command) => Promise<Result>;
}) {
  const [board, setBoard] = useState<Board>(),
    [message, say] = useState("Loading…"),
    [busy, wait] = useState(false),
    [picked, go] = useState<Tab>(),
    [search, find] = useState("");
  const tab = picked ?? first;
  const [edit, select] = useState<{ draft: Draft; old?: Entry }>();
  const locked = useRef(false),
    rpc = useRef(send),
    box = useRef<HTMLDivElement>(null);
  rpc.current = send;
  function reset() {
    select(undefined);
    find("");
    say("");
    box.current?.scrollTo(0, 0);
  }
  async function run(input: Command, exporting = false) {
    if (locked.current) return;
    locked.current = true;
    wait(true);
    try {
      const result = await rpc.current({ ...input, revision: board?.revision });
      if (result.message) {
        say(result.message);
        box.current?.scrollTo(0, 0);
        return;
      }
      if (exporting) {
        if (result.board.revision !== board?.revision) {
          say("Board changed. Reload and review before exporting.");
          return;
        }
        download(result.board.entries);
        return;
      }
      setBoard(result.board);
      reset();
      if (input.action === "import") go("Contacts");
      if (input.action !== "get")
        say(input.action === "delete" ? "Deleted." : "Saved.");
    } catch {
      setBoard(undefined);
      reset();
      say(
        "Unavailable. Check private session access and reload to verify the last change.",
      );
    } finally {
      locked.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    void run({ action: "get" });
  }, []);
  function open(draft: Draft, old?: Entry) {
    reset();
    select({ draft, old });
  }
  const entries = board?.entries ?? [],
    today = localDate(),
    stats = metrics(entries, today);
  const names = new Map(entries.map((e) => [e.id, e.name]));
  const filtered = entries.filter((e) =>
    [
      e.name,
      names.get(e.company),
      names.get(e.contact),
      e.email,
      e.phone,
      e.next,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  const companies = entries.filter((e) => e.kind === "Company");
  const kind =
    tab === "Companies" ? "Company" : tab === "Contacts" ? "Contact" : "Deal";
  const visible = filtered.filter((e) => e.kind === kind);
  const due = visible
    .filter((e) => e.next && !closed(e))
    .sort((a, b) => (a.due || "z").localeCompare(b.due || "z"));
  function card(e: Entry) {
    return (
      <button
        className={css.card}
        key={e.id}
        onClick={() => open(draftOf(e), e)}
      >
        <strong>{e.name}</strong>
        {e.kind === "Company" ? (
          <small>
            {entries.filter((r) => r.company === e.id).length} linked records
          </small>
        ) : (
          <small>
            {[names.get(e.company), names.get(e.contact), e.email, e.phone]
              .filter(Boolean)
              .join(" · ")}
          </small>
        )}
        {e.amount && <span>{amount(Number(e.amount))}</span>}
        {e.next && (
          <span>
            {e.due && (
              <b>
                {e.due < today
                  ? "Overdue · "
                  : e.due === today
                    ? "Today · "
                    : ""}
                {e.due}{" "}
              </b>
            )}
            {e.next}
          </span>
        )}
      </button>
    );
  }
  return (
    <div ref={box} className={css.box} spellCheck={false}>
      <header className={css.row}>
        <strong>Private CRM</strong>
        <button disabled={busy} onClick={() => void run({ action: "get" })}>
          {edit ? "Discard & reload" : "Reload"}
        </button>
      </header>
      <div role="status">{busy ? "Working…" : message}</div>
      {board && (
        <fieldset disabled={busy}>
          {edit ? (
            <Form {...edit} entries={entries} cancel={reset} run={run} />
          ) : (
            <>
              <div className={css.stats}>
                <span>
                  <strong>{amount(stats.amount)}</strong>Open value ·{" "}
                  {stats.open} deals
                </span>
                <span>
                  <strong>
                    {stats.won} / {stats.decided}
                  </strong>
                  Won / closed
                </span>
                <span>
                  <strong>{stats.due}</strong>Due by today
                </span>
              </div>
              <nav className={css.row}>
                {tabs.map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => {
                      reset();
                      go(t);
                    }}
                  >
                    {t}
                  </button>
                ))}
              </nav>
              {tab === "CSV" ? (
                <Transfer key={board.revision} board={board} run={run} />
              ) : (
                <>
                  <div className={css.row}>
                    <input
                      type="search"
                      autoComplete="off"
                      aria-label="Search records"
                      placeholder="Search records"
                      value={search}
                      onChange={(e) => find(e.target.value)}
                    />
                    {companies.length === 0 ? (
                      <button onClick={() => open(blank("Company"))}>
                        + Company
                      </button>
                    ) : (
                      <button
                        onClick={() =>
                          open({
                            ...blank(kind),
                            company:
                              kind !== "Company" && companies.length === 1
                                ? companies[0]!.id
                                : "",
                          })
                        }
                      >
                        + {kind}
                      </button>
                    )}
                  </div>
                  {!companies.length ? (
                    <p>
                      Start with a company, then add contacts and deals. You can
                      also review a contacts CSV.
                    </p>
                  ) : tab === "Pipeline" ? (
                    <div className={css.lanes}>
                      {stages.map((stage) => {
                        const lane = visible.filter((e) => e.stage === stage);
                        return (
                          <section key={stage}>
                            <b>
                              {stage} · {lane.length}
                            </b>
                            {lane.map(card)}
                            {!lane.length && <small>No deals</small>}
                          </section>
                        );
                      })}
                    </div>
                  ) : tab === "Follow-ups" ? (
                    due.length ? (
                      due.map(card)
                    ) : (
                      <p>
                        No matching follow-ups. Set a next action on an open
                        deal.
                      </p>
                    )
                  ) : visible.length ? (
                    visible.map(card)
                  ) : (
                    <p>No matching records.</p>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
      )}
    </div>
  );
}

type Run = (c: Command, exporting?: boolean) => Promise<void>;
function Form({
  draft,
  old,
  entries,
  cancel,
  run,
}: {
  draft: Draft;
  old?: Entry;
  entries: Entry[];
  cancel: () => void;
  run: Run;
}) {
  const [d, set] = useState(draft),
    [note, write] = useState(""),
    [remove, confirm] = useState(false);
  const contacts = entries.filter(
    (e) => e.kind === "Contact" && e.company === d.company,
  );
  const linked = old
    ? entries.filter((e) => e.company === old.id || e.contact === old.id)
    : [];
  function field(
    key: "name" | "email" | "phone" | "amount" | "due" | "next",
    label: string,
    max: number,
    type = "text",
  ) {
    return (
      <label>
        {label}
        <input
          type={type}
          required={key === "name"}
          maxLength={max}
          value={d[key]}
          onChange={(e) => set({ ...d, [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <form
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        if (!remove) void run({ action: "save", draft: d, id: old?.id, note });
      }}
    >
      <strong>
        {old ? "Edit" : "New"} {d.kind.toLowerCase()}
      </strong>
      {field("name", "Name", 120)}
      {d.kind !== "Company" && (
        <label>
          Company
          <select
            required
            value={d.company}
            onChange={(e) =>
              set({ ...d, company: e.target.value, contact: "" })
            }
          >
            <option value="" disabled>
              Choose a company
            </option>
            {entries
              .filter((e) => e.kind === "Company")
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </select>
        </label>
      )}
      {d.kind === "Contact" && (
        <>
          {field("email", "Email", 160, "email")}
          {field("phone", "Phone", 40, "tel")}
        </>
      )}
      {d.kind === "Deal" && (
        <>
          <label>
            Contact
            <select
              value={d.contact}
              onChange={(e) => set({ ...d, contact: e.target.value })}
            >
              <option value="">None</option>
              {contacts.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          {field("amount", "Amount · one currency per board", 14)}
          <label>
            Stage
            <select
              value={d.stage}
              onChange={(e) =>
                set({ ...d, stage: e.target.value as Draft["stage"] })
              }
            >
              {stages.map((stage) => (
                <option key={stage}>{stage}</option>
              ))}
            </select>
          </label>
          {(!closed(d) || d.next || d.due) && (
            <>
              {field("next", "Next action", 180)}
              {field("due", "Follow-up date", 10, "date")}
              {(d.next || d.due) && (
                <button
                  type="button"
                  onClick={() => set({ ...d, next: "", due: "" })}
                >
                  Clear follow-up
                </button>
              )}
            </>
          )}
        </>
      )}
      <label>
        New history note
        <input
          maxLength={600}
          value={note}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className={css.row}>
        <button type="submit" disabled={remove}>
          Save
        </button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        {old && (
          <button type="button" onClick={() => confirm(!remove)}>
            {remove ? "Keep" : "Delete…"}
          </button>
        )}
      </div>
      {remove && (
        <button
          type="button"
          onClick={() => void run({ action: "delete", id: old?.id })}
        >
          Confirm deletion including history
        </button>
      )}
      {old && (
        <>
          {linked.length > 0 && (
            <>
              <b>Linked records · {linked.length}</b>
              {linked.map((e) => (
                <p key={e.id}>
                  {e.kind} · {e.name}{" "}
                  {e.kind === "Deal" ? "· " + e.stage : e.email}
                </p>
              ))}
            </>
          )}
          <b>Recent history · up to 40 entries</b>
          {old.history.map((h, i) => (
            <p key={i}>
              <small>{new Date(h.at).toLocaleString()}</small>
              <br />
              {h.text}
            </p>
          ))}
        </>
      )}
    </form>
  );
}
function Transfer({ board, run }: { board: Board; run: Run }) {
  const [csv, set] = useState(""),
    [review, show] = useState<Result>();
  const added = review?.board.entries.slice(board.entries.length) ?? [];
  const names = new Map(review?.board.entries.map((e) => [e.id, e.name]));
  function preview() {
    let id = 0;
    show(
      change(
        board,
        { action: "import", revision: board.revision, csv },
        () => `preview-${id++}`.padEnd(36, "_"),
        new Date().toISOString(),
      ),
    );
  }
  return (
    <>
      <strong>Import contacts</strong>
      <p>
        Paste up to 100 contacts (64 KiB). First line: company,name,email,phone.
        New companies will also be created. Duplicates stop the entire import.
      </p>
      <textarea
        autoComplete="off"
        aria-label="Contact CSV"
        rows={5}
        maxLength={65537}
        value={csv}
        onChange={(e) => {
          set(e.target.value);
          show(undefined);
        }}
      />
      <button disabled={!csv} onClick={preview}>
        Review CSV
      </button>
      {review &&
        (review.message ? (
          <p role="alert">{review.message}</p>
        ) : (
          <>
            {added.map((e) => (
              <p key={e.id}>
                {e.kind === "Company"
                  ? `New company: ${e.name}`
                  : [e.name, names.get(e.company), e.email, e.phone]
                      .filter(Boolean)
                      .join(" · ")}
              </p>
            ))}
            <button onClick={() => void run({ action: "import", csv })}>
              Confirm {added.length} new records
            </button>
          </>
        ))}
      <strong>Export contacts</strong>
      <p>
        Downloads all contact fields and company names as plain text. No notes
        or deals. Treat spreadsheet data as text.
      </p>
      <button
        disabled={!board.entries.some((e) => e.kind === "Contact")}
        onClick={() => void run({ action: "get" }, true)}
      >
        Download contacts CSV
      </button>
    </>
  );
}
