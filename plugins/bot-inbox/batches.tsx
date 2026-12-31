import { useState } from "react";
import type { Batch } from "./plugin.ts";

const titles = {
  alert: "Telegram alert",
  summary: "Isolated summary",
  reply: "Isolated run · replies allowed",
};
const statuses = {
  dispatched: "Dispatch attempted · no confirmation",
  accepted: "Alert accepted by Telegram",
  started: "Run started · no completion recorded",
  unconfirmed: "Run started · completion unconfirmed",
  completed: "Run completed · final answer observed",
};
const clock = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "medium",
});
const pageSize = 10;

export function Batches({ rows }: { rows: Batch[] }) {
  const [page, setPage] = useState(0);
  const offset = page * pageSize;
  const visible = rows.slice(offset, offset + pageSize);
  return (
    <>
      <p>
        Up to 100 recent batches for this watch, newest first. Dispatch times
        are local.
      </p>
      <p>
        Run completion does not confirm a mailbox reply or summary delivery. An
        accepted alert is not a read receipt.
      </p>
      <nav aria-label="Browse batches">
        <button disabled={!page} onClick={() => setPage(page - 1)}>
          Newer
        </button>
        <span role="status">
          {offset + 1}–{offset + visible.length} of {rows.length}
        </span>
        <button
          disabled={offset + pageSize >= rows.length}
          onClick={() => setPage(page + 1)}
        >
          Older
        </button>
      </nav>
      <ol start={offset + 1}>
        {visible.map(({ kind, status, at }, index) => (
          <li key={index}>
            <strong>{titles[kind]}</strong>
            <time dateTime={new Date(at).toISOString()}>
              {clock.format(at)}
            </time>
            <span>{statuses[status]}</span>
          </li>
        ))}
      </ol>
    </>
  );
}
