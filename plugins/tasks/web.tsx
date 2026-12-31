import { display, useDisplay } from "./display.tsx";
import {
  defineFacet,
  idOf,
  Translations,
  type SessionId,
  type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
  BuildIcon,
  thingPage,
  type ThingViewProps,
  type RouteShape,
  useLinks,
  useThing,
  useThings,
  useAction,
} from "@earendil-works/pi-roam/v1/web";
import {
  composerPart,
  type ComposerButtonProps,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import {
  Availability,
  visible,
  Board,
  labels,
  view,
  type Plan,
  type Move,
} from "./contract.ts";
import { tasks, prefProgress, progressOptions } from "./plugin.ts";
import { ongoing } from "./core.ts";
import { Kanban, titles } from "./kanban.tsx";
import css from "./web.module.css";

// Keep the original checklist as the default, including existing links.
type Layout = "checklist" | "kanban";
const layout: RouteShape<Layout> = {
  parse: (piece) => {
    if (!piece.length) return { value: "checklist", inner: [] };
    if (piece.length === 1 && piece[0] === "kanban")
      return { value: "kanban", inner: [] };
  },
  format: (mode) => (mode === "kanban" ? ["kanban"] : []),
};

export default defineFacet((_host, self) => {
  display(
    self,
    prefProgress,
    labels.message("displayGroup"),
    labels.message("prefProgress"),
    progressOptions,
  );
  self.contribute(Translations, labels.translations);
  thingPage(self, Availability, {
    title: labels.message("access"),
    icon: BuildIcon,
    configuration: true,
    views: [],
    hiddenLine: labels.message("unavailable"),
  });
  thingPage(self, Board, {
    title: labels.message("name"),
    icon: BuildIcon,
    views: [
      {
        id: view,
        title: labels.message("view"),
        area: "main",
        component: Page,
        route: layout,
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
function useAvailable(workspace: WorkspaceId) {
  const access = useThings(workspace, { kind: Availability });
  return access.kind === "ready" && access.rows.some(visible);
}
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
type ChipProps = { session: SessionId; draft: (revision: number) => void };
function Chip(props: ChipProps) {
  return useAvailable(props.session) ? <ActiveChip {...props} /> : null;
}
function ActiveChip({ session, draft }: ChipProps) {
  const listed = useThings(session, { kind: Board });
  const rows =
    listed.kind === "ready"
      ? listed.rows.filter((r) => r.from === null && !r.hidden)
      : [];
  const links = useLinks();
  const thing = rows.length === 1 ? idOf(Board, rows[0]!) : undefined;
  const board = useThing(Board, session, thing, read);
  if (board.kind !== "ready" || !thing) return null;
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
        <button
          type="button"
          onClick={() =>
            links.open(
              { kind: "thing", workspace: session, thing },
              { kind: "view", view, piece: layout.format("kanban") },
            )
          }
        >
          Open Kanban
        </button>
      </div>
    </details>
  );
}
function Steps({
  plan: p,
  children,
}: {
  plan: Plan;
  children?: React.ReactNode;
}) {
  return (
    <>
      <progress
        aria-label="Completed steps"
        value={p.done}
        max={p.steps.length}
      />
      {children ?? (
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
      )}
      {p.note && <p>{p.note}</p>}
    </>
  );
}
type Props = ThingViewProps<typeof Board, ["plan"], Layout>;
function Page(props: Props) {
  return useAvailable(props.workspace) ? <PlanPage {...props} /> : null;
}
function PlanPage({ held, route }: Props) {
  const p = held.data.plan,
    write = held.can.write;
  const action = useAction(write);
  const [notice, report] = useState("");
  const [moved, setMoved] = useState<Pick<Move, "revision" | "index">>();
  if (!p.steps.length)
    return (
      <section className={css.page}>
        Ask Pi to track a goal with a checklist in this session.
      </section>
    );
  const board = route.value === "kanban";
  const update = async (op: "pause" | "resume" | "cancel" | Move) => {
    if (!write || action.pending) return;
    if (typeof op === "string") {
      const verb = { pause: "Pause", cancel: "Cancel", resume: "Resume" }[op];
      if (!confirm(`${verb} tracking? This does not start or stop an agent.`))
        return;
    } else if (
      op.to === "done" &&
      p.done + 1 === p.steps.length &&
      !confirm(
        "Mark the last step done? The finished checklist becomes read-only.",
      )
    )
      return;
    const r = await action.run((ctx) =>
      typeof op === "string"
        ? write.change({ action: op, revision: p.revision }, ctx)
        : write.move(op, ctx),
    );
    if (r.kind !== "done") report("Could not save. Check the current task.");
    else if (r.value.message === "Saved" && typeof op !== "string") {
      const { revision, steps, done } = r.value.plan;
      const index = { todo: steps.length - 1, doing: done, done: done - 1 }[
        op.to
      ];
      setMoved({ revision, index });
      report(`Moved to ${titles[op.to]}. Now step ${index + 1}.`);
    } else report(r.value.message);
  };
  return (
    <section className={css.page} data-board={board}>
      <small>
        {p.status} · {p.done} of {p.steps.length}
      </small>
      <h2>{p.goal}</h2>
      <div className={css.layouts} role="group" aria-label="Task view">
        <button
          type="button"
          aria-pressed={!board}
          onClick={() => {
            setMoved(undefined);
            route.replace("checklist");
          }}
        >
          Checklist
        </button>
        <button
          type="button"
          aria-pressed={board}
          onClick={() => route.replace("kanban")}
        >
          Kanban
        </button>
      </div>
      <div role="status">{action.pending ? "Saving…" : notice}</div>
      <Steps plan={p}>
        {board ? (
          <Kanban
            key={p.revision}
            plan={p}
            pending={action.pending}
            focus={moved?.revision === p.revision ? moved.index : undefined}
            onMove={write && update}
          />
        ) : null}
      </Steps>
      {ongoing(p) && write && (
        <>
          {p.status === "active" ? (
            <button
              type="button"
              disabled={action.pending}
              onClick={() => update("pause")}
            >
              Pause tracking
            </button>
          ) : (
            <button
              type="button"
              disabled={action.pending}
              onClick={() => update("resume")}
            >
              Resume tracking
            </button>
          )}
          <button
            type="button"
            disabled={action.pending}
            onClick={() => update("cancel")}
          >
            Cancel tracking
          </button>
          <p>
            Use Stop in chat to interrupt a running agent. Ask Pi to continue
            when ready.
          </p>
        </>
      )}
    </section>
  );
}
