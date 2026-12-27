import { useState, useEffect, useRef } from "react";
import type { State, Command, Draft } from "./contract.ts";
import {
  blank,
  validate,
  diff,
  matcher,
  overlaps,
  suggest,
  review,
} from "./core.ts";
import css from "./web.module.css";

function download(text: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.download = "skill-review.txt";
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function Ideas({ start }: { start: (draft: Draft) => void }) {
  const [examples, set] = useState("");
  const idea = suggest(examples);
  return (
    <details>
      <summary>Find a repeated workflow</summary>
      <label>
        Example requests · one per line
        <textarea
          rows={4}
          maxLength={2000}
          value={examples}
          placeholder={"Review batch A\nReview batch B"}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <small>
        Only these examples are compared, here in the pane. Enter two different
        requests with a shared phrase. No chat access.
      </small>
      {idea ? (
        <p>
          Repeated phrase: <strong>{idea.triggers}</strong>
          <br />
          <button onClick={() => start(idea)}>Start from phrase</button>
        </p>
      ) : (
        examples.trim() && <p>No repeated phrase yet.</p>
      )}
    </details>
  );
}
function Checks({ draft, others }: { draft: Draft; others: Draft[] }) {
  const [positive, yes] = useState(""),
    [negative, no] = useState("");
  const test = matcher(draft);
  const compare = others.map((d) => ({ name: d.name, test: matcher(d) }));
  const cases = [positive, negative].flatMap((input, index) =>
    input
      .split("\n")
      .filter((s) => s.trim())
      .map((sample) => ({
        sample,
        pass: test(sample) === (index === 0),
        also: compare.filter((d) => d.test(sample)).map((d) => d.name),
      })),
  );
  return (
    <details>
      <summary>
        Test triggers{" "}
        {cases.length
          ? `· ${cases.filter((c) => c.pass).length}/${cases.length} passed`
          : ""}
      </summary>
      <small>
        Local phrase check, not Pi’s selection. One example per line. Tests are
        not saved.
      </small>
      <label>
        Should match
        <textarea
          rows={2}
          maxLength={1000}
          value={positive}
          onChange={(e) => yes(e.target.value)}
        />
      </label>
      <label>
        Should not match
        <textarea
          rows={2}
          maxLength={1000}
          value={negative}
          onChange={(e) => no(e.target.value)}
        />
      </label>
      {cases.map(({ sample, pass, also }, i) => (
        <p key={i}>
          <strong>{pass ? "Pass" : "Fail"}</strong> · {sample}
          {also.length > 0 && (
            <>
              <br />
              Other matches: {also.join(", ")}
            </>
          )}
        </p>
      ))}
    </details>
  );
}
export function Editor({
  send,
  sort,
}: {
  sort: "Name" | "Recent";
  send: (input: Command) => Promise<State>;
}) {
  const [state, set] = useState<State>(),
    [draft, edit] = useState<Draft>(),
    [query, filter] = useState(""),
    [message, say] = useState(""),
    [busy, wait] = useState(false);
  const rpc = useRef(send),
    lock = useRef(false);
  rpc.current = send;
  async function run(input: Command) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    say("");
    try {
      const next = await rpc.current(input);
      if (next.message) {
        say(next.message);
        return;
      }
      set(next);
      edit(next.items.find((i) => i.id === next.selected)?.head.draft);
      if (input.action === "save" || input.action === "create")
        say("Draft saved.");
      if (input.action === "restore") say("Restored as a new revision.");
      if (input.action === "delete") say("Draft and history removed.");
    } catch {
      say(
        "Library unavailable. Check session privacy and reload before retrying.",
      );
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    void run({ action: "list" });
  }, []);
  const current = state?.items.find((i) => i.id === state.selected),
    head = current?.head;
  const changes = draft ? diff(head?.draft ?? blank, draft) : "";
  const problem = draft ? validate(draft) : "";
  const others = (state?.items ?? [])
    .filter((i) => i !== current)
    .map((i) => i.head.draft);
  const visible = state?.items.filter(({ head: { draft: d } }) =>
    [d.name, d.description, d.triggers].some((s) =>
      s.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  if (sort === "Name")
    visible?.sort((a, b) => a.head.draft.name.localeCompare(b.head.draft.name));
  const ref = current
    ? { id: current.id, revision: current.head.revision }
    : {};
  function start(value: Draft) {
    edit(value);
    say("");
  }
  function back() {
    if (
      !changes ||
      window.confirm("Discard your unsaved changes and reload the library?")
    )
      void run({ action: "list" });
  }
  return (
    <div className={css.panel} spellCheck={false}>
      <fieldset disabled={busy}>
        <header>
          <strong>
            {draft
              ? head
                ? `Draft · v${head.revision}`
                : "New draft"
              : "Draft library"}
          </strong>
          <button onClick={back}>{draft ? "Back to library" : "Reload"}</button>
        </header>
        <small>
          Owner only · Local drafts, not installed skills. Nothing runs here.
        </small>
        <div role="status">{busy ? "Loading…" : message}</div>
        {state && !draft && (
          <>
            <p>
              <button
                onClick={() => start(blank)}
                disabled={state.items.length >= 30}
              >
                New draft
              </button>{" "}
              {state.items.length} / 30
            </p>
            {state.items.length < 30 && <Ideas start={start} />}
            <label>
              Search library
              <input
                type="search"
                value={query}
                onChange={(e) => filter(e.target.value)}
                placeholder="Name, description or trigger"
              />
            </label>
            {!visible?.length && (
              <p>
                {state.items.length
                  ? "No matches."
                  : "Start with a workflow you want to repeat."}
              </p>
            )}
            {visible?.map(({ id, head: v }) => (
              <article key={id}>
                <header>
                  <button onClick={() => run({ action: "open", id })}>
                    {v.draft.name}
                  </button>
                  <small>v{v.revision}</small>
                </header>
                {v.draft.description}
                <br />
                <small>{new Date(v.at).toLocaleString()}</small>
              </article>
            ))}
          </>
        )}
        {state && draft && (
          <>
            <p>
              Keep secrets and personal details out of drafts. Only saved
              revisions persist.
            </p>
            <label>
              Name
              <input
                value={draft.name}
                placeholder="review-batch"
                maxLength={64}
                onChange={(e) => start({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              When to use
              <input
                maxLength={400}
                value={draft.description}
                onChange={(e) =>
                  start({ ...draft, description: e.target.value })
                }
              />
            </label>
            <label>
              Test triggers · one phrase per line
              <textarea
                rows={2}
                maxLength={500}
                value={draft.triggers}
                onChange={(e) => start({ ...draft, triggers: e.target.value })}
              />
            </label>
            <label>
              Steps · plain text or Markdown
              <textarea
                rows={8}
                maxLength={6000}
                value={draft.body}
                onChange={(e) => start({ ...draft, body: e.target.value })}
              />
            </label>
            {others.map((d) => {
              const reason = overlaps(draft, d);
              return reason ? (
                <p key={d.name}>
                  {reason}: {d.name}
                </p>
              ) : null;
            })}
            <Checks draft={draft} others={others} />
            {changes && head && (
              <details>
                <summary>Unsaved changes</summary>
                <pre>{changes}</pre>
              </details>
            )}
            <p>
              <button
                disabled={
                  !changes ||
                  !!problem ||
                  others.some((d) => draft.name === d.name)
                }
                onClick={() =>
                  run({ action: head ? "save" : "create", draft, ...ref })
                }
              >
                Save draft
              </button>{" "}
              <small>{problem || "Keeps the latest 20 revisions."}</small>
            </p>
            {head && (
              <>
                <details>
                  <summary>History · {state.history.length} earlier</summary>
                  {[head, ...state.history].map((v) => {
                    const delta = diff(head.draft, v.draft);
                    return (
                      <article key={v.revision}>
                        <strong>
                          v{v.revision} {v === head ? "· current" : ""}{" "}
                          {v.restoredFrom
                            ? `· restored from v${v.restoredFrom}`
                            : ""}
                        </strong>
                        <small>{new Date(v.at).toLocaleString()}</small>
                        {v !== head && (
                          <details>
                            <summary>
                              Compare with saved v{head.revision}
                            </summary>
                            <pre>{delta || "Identical"}</pre>
                            <button
                              disabled={!!changes || !delta}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Restore v${v.revision} as a new revision?`,
                                  )
                                )
                                  void run({
                                    action: "restore",
                                    target: v.revision,
                                    ...ref,
                                  });
                              }}
                            >
                              Restore v{v.revision}
                            </button>
                          </details>
                        )}
                      </article>
                    );
                  })}
                </details>
                {!changes && (
                  <details>
                    <summary>Export saved v{head.revision} for review</summary>
                    <p>
                      Check the full text before downloading. Test triggers and
                      history are excluded. This is not an installation.
                    </p>
                    <pre>{review(head.draft)}</pre>
                    <button onClick={() => download(review(head.draft))}>
                      Download .txt
                    </button>
                  </details>
                )}
                <details>
                  <summary>Remove draft</summary>
                  <button
                    disabled={!!changes}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Permanently delete ${head.draft.name} and all its versions?`,
                        )
                      )
                        void run({ action: "delete", ...ref });
                    }}
                  >
                    Delete draft and history
                  </button>
                </details>
              </>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
