import { display, useDisplay } from "./display.tsx";
import {
  defineFacet,
  idOf,
  Translations,
  type SessionId,
} from "@earendil-works/pi-roam/v1";
import {
  BuildIcon,
  thingPage,
  type ThingViewProps,
  useThing,
  useThings,
  useAction,
} from "@earendil-works/pi-roam/v1/web";
import {
  composerPart,
  type ComposerButtonProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { Board, labels, view, type Plan } from "./contract.ts";
import { tasks, prefProgress } from "./plugin.ts";
import { ongoing } from "./core.ts";
import css from "./web.module.css";

export default defineFacet((_host, self) => {
  display(
    self,
    prefProgress,
    labels.message("displayGroup"),
    labels.message("prefProgress"),
    { Show: "Show", Hide: "Hide" },
  );
  self.contribute(Translations, labels.translations);
  thingPage(self, Board, {
    title: labels.message("name"),
    icon: BuildIcon,
    views: [
      {
        id: view,
        title: labels.message("view"),
        area: "main",
        component: Page,
        read: ["plan"],
      },
    ],
  });
  composerPart(self, {
    slot: "below",
    part: tasks.id("progress"),
    component: Progress,
  });
});
const read = ["plan"] as const;
function Progress({ where, insert, focus }: ComposerButtonProps) {
  return useDisplay(prefProgress) === "Show" && where.session ? (
    <Chip
      key={where.session}
      session={where.session}
      draft={(revision) => {
        insert(
          `Review the task at revision ${revision}. If unchanged, resume from the first unfinished step, respecting all approval requirements.`,
        );
        focus();
      }}
    />
  ) : null;
}
function Chip({
  session,
  draft,
}: {
  session: SessionId;
  draft: (revision: number) => void;
}) {
  const listed = useThings(session, { kind: Board });
  const rows =
    listed.kind === "ready"
      ? listed.rows.filter((r) => r.from === null && !r.hidden)
      : [];
  const board = useThing(
    Board,
    session,
    rows.length === 1 ? idOf(Board, rows[0]!) : undefined,
    read,
  );
  if (board.kind !== "ready") return null;
  const p = board.held.data.plan;
  if (!ongoing(p)) return null;
  return (
    <details className={css.card}>
      <summary>
        <b>
          {p.done}/{p.steps.length}
        </b>{" "}
        <span>
          {p.status === "active"
            ? p.steps[p.done]
            : p.status === "paused"
              ? "Paused"
              : "Blocked"}
        </span>
      </summary>
      <div className={css.scroll}>
        <strong>{p.goal}</strong>
        <Steps plan={p} />
        <button type="button" onClick={() => draft(p.revision)}>
          Draft continuation
        </button>
      </div>
    </details>
  );
}
function Steps({ plan: p }: { plan: Plan }) {
  return (
    <>
      <progress
        aria-label="Completed steps"
        value={p.done}
        max={p.steps.length}
      />
      <ol>
        {p.steps.map((step, i) => (
          <li
            key={i}
            aria-current={i === p.done && ongoing(p) ? "step" : undefined}
          >
            {i < p.done ? <s>✓ {step}</s> : step}
          </li>
        ))}
      </ol>
      {p.note && <p>{p.note}</p>}
    </>
  );
}
function Page({ held }: ThingViewProps<typeof Board, ["plan"]>) {
  const p = held.data.plan,
    write = held.can.write;
  const action = useAction(write);
  const [notice, report] = useState("");
  if (!p.steps.length)
    return (
      <section className={css.page}>
        Ask Pi to track a goal with a checklist in this session.
      </section>
    );
  const update = async (op: "pause" | "cancel") => {
    if (
      !write ||
      !confirm(
        `${op === "pause" ? "Pause" : "Cancel"} tracking? This does not stop a running agent.`,
      )
    )
      return;
    const r = await action.run((ctx) =>
      write.change({ action: op, revision: p.revision }, ctx),
    );
    report(
      r.kind !== "done"
        ? "Could not save. Check the current task."
        : r.value.message,
    );
  };
  return (
    <section className={css.page}>
      <small>
        {p.status} · {p.done} of {p.steps.length}
      </small>
      <h2>{p.goal}</h2>
      <Steps plan={p} />
      {ongoing(p) && write && (
        <>
          {p.status === "active" && (
            <button type="button" onClick={() => update("pause")}>
              Pause tracking
            </button>
          )}
          <button type="button" onClick={() => update("cancel")}>
            Cancel tracking
          </button>
          <p>
            Use Stop in chat to interrupt a running agent. Ask Pi to continue
            when ready.
          </p>
        </>
      )}
      <div role="status">{notice}</div>
    </section>
  );
}
