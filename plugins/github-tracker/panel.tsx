import { useEffect, useState } from "react";
import { type PlainAccess, useAction } from "@earendil-works/pi-roam/v1/web";
import {
  MAX_ITEMS,
  MAX_NAME,
  MAX_REPOS,
  type Report,
  type Request,
  repository,
  type Tracker,
} from "./contract.ts";
import css from "./web.module.css";

export function Results({ report }: { report: Report }) {
  const { items, more, checked } = report;
  const name = repository(report.name);
  if (!name) return null;
  const prs = items.filter((item) => item.kind === "PR").length;
  return (
    <>
      <small>Checked {new Date(checked).toLocaleString()}</small>
      {more && (
        <p>
          Showing only the {MAX_ITEMS} most recently updated open items, not all
          results.
        </p>
      )}
      {items.length === 0 ? (
        <p>No open PRs or issues.</p>
      ) : (
        <>
          <p>
            Shown: {prs} PRs · {items.length - prs} issues
          </p>
          <ul>
            {items.map((item) => (
              <li key={item.number}>
                <div className={css.row}>
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://github.com/${name}/${item.kind === "PR" ? "pull" : "issues"}/${item.number}`}
                  >
                    {item.draft && "Draft "}
                    {item.kind} #{item.number}
                  </a>
                  <small>
                    Updated {new Date(item.updated).toLocaleString()}
                  </small>
                </div>
                <bdi>{item.title}</bdi>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function Panel({ api }: { api: PlainAccess<typeof Tracker> }) {
  const { run, overlap, pending } = useAction(api);
  const [name, setName] = useState("");
  const [names, setNames] = useState<string[]>();
  const [reports, setReports] = useState(new Map<string, Report>());
  const [message, setMessage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const failure = "Unavailable. Reopen in an enabled, owner-only chat.";

  useEffect(() => {
    let current = true;
    // Local names only. No refresh on mount, focus, navigation or changes to the list.
    void overlap((ctx) => api.run({ action: "list" }, ctx)).then((result) => {
      if (!current) return;
      if (result.kind === "done") setNames(result.value.names);
      else setMessage(failure);
    });
    return () => {
      current = false;
    };
  }, [api, overlap]);

  async function send(input: Request) {
    setConfirm(false);
    setMessage(input.action === "refresh" ? `Checking ${input.name}…` : "");
    const result = await run((ctx) => api.run(input, ctx));
    if (result.kind === "busy") return;
    if (result.kind === "failed") {
      setReports(new Map());
      setNames(undefined);
      setMessage(failure);
      return;
    }
    const { names, message, report } = result.value;
    setNames(names);
    setMessage(message);
    if (input.action === "add" && !message) setName("");
    const refreshed = input.action === "refresh" ? input.name : undefined;
    const next = new Map(reports);
    for (const repo of next.keys()) {
      if (!names.includes(repo) || repo === refreshed) next.delete(repo);
    }
    if (report) next.set(report.name, report);
    setReports(next);
  }

  if (!names)
    return <p role="status">{message || "Loading saved repositories…"}</p>;
  const valid = repository(name);
  return (
    <section className={css.panel} aria-label="GitHub Tracker">
      <strong>
        Public repositories · {names.length}/{MAX_REPOS}
      </strong>
      <p>
        Saved only for this chat. Refresh sends that repository name to GitHub.
        No sign-in or automatic updates.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && valid) void send({ action: "add", name: valid });
        }}
      >
        <label>
          Public owner/repository
          <input
            value={name}
            disabled={pending}
            maxLength={MAX_NAME}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
            placeholder="example/project"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {name && !valid && <small>Enter a name only. No URLs or tokens.</small>}
        <div className={css.row}>
          <button disabled={pending || !valid || names.length >= MAX_REPOS}>
            Add to chat
          </button>
          {names.length > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => setConfirm(!confirm)}
            >
              {confirm ? "Cancel" : "Clear list"}
            </button>
          )}
        </div>
        {confirm && (
          <button
            type="button"
            disabled={pending}
            onClick={() => void send({ action: "clear" })}
          >
            Remove all repositories from this chat
          </button>
        )}
      </form>
      <div role="status">{message}</div>
      {names.map((repo) => {
        const report = reports.get(repo);
        return (
          <article key={repo}>
            <strong>{repo}</strong>
            <div className={css.row}>
              <button
                disabled={pending}
                onClick={() => void send({ action: "refresh", name: repo })}
              >
                Refresh
              </button>
              <button
                disabled={pending}
                onClick={() => void send({ action: "remove", name: repo })}
              >
                Remove
              </button>
            </div>
            {report && <Results report={report} />}
          </article>
        );
      })}
    </section>
  );
}
