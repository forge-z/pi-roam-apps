import { useLayoutEffect, useRef, useState } from "react";
import { lanes, type Move, type Plan } from "./contract.ts";
import { canMove, lane, ongoing } from "./core.ts";
import css from "./web.module.css";

export const titles = { todo: "To do", doing: "In progress", done: "Done" };

type Props = {
  plan: Plan;
  pending: boolean;
  focus?: number;
  onMove?: (move: Move) => void;
};

export function Kanban({ plan, pending, focus, onMove }: Props) {
  // The actual drag stays inside this board. Never put a task, workspace or
  // even a card index on the system drag clipboard, or parse incoming data.
  const [drag, setDrag] = useState<Pick<Move, "revision" | "index">>();
  const editable = !!onMove && plan.status === "active";
  const { revision } = plan;
  // The activating button disappears when a card changes lanes. Keep the
  // keyboard at the moved card rather than dropping focus back to the page.
  const moved = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    moved.current?.focus();
  }, [focus]);
  return (
    <>
      <p className={css.hint}>
        {!onMove || !ongoing(plan)
          ? "Read-only board."
          : !editable
            ? "Resume tracking before moving cards."
            : "Drag a card or choose a destination. One step is in progress. Moving a step there makes it first; To do puts it last. Done marks only that step complete. Moves update the shared list, not the agent."}
      </p>
      <div className={css.board} aria-busy={pending}>
        {lanes.map((to) => {
          const cards = plan.steps.flatMap((step, index) =>
            lane(plan, index) === to ? [{ step, index }] : [],
          );
          const drop =
            editable &&
            !pending &&
            drag?.revision === revision &&
            canMove(plan, drag.index, to);
          return (
            <section
              key={to}
              aria-label={titles[to]}
              className={css.lane}
              data-lane={to}
              data-drop={drop}
              onDragOver={(event) => {
                if (!drop) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDrag(undefined);
                if (drop) onMove?.({ ...drag, to });
              }}
            >
              <h3>
                {titles[to]} <span>{cards.length}</span>
              </h3>
              {!cards.length && <p>{drop ? "Drop here" : "No steps"}</p>}
              {cards.map(({ step, index }) => (
                <article
                  className={css.step}
                  key={index}
                  tabIndex={-1}
                  ref={index === focus ? moved : undefined}
                  draggable={editable && !pending}
                  onDragStart={(event) => {
                    if (!editable || pending) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.clearData();
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData(
                      "application/x-forge-task",
                      "card",
                    );
                    setDrag({ index, revision });
                  }}
                  onDragEnd={() => setDrag(undefined)}
                >
                  <small>Step {index + 1}</small>
                  <div>{step}</div>
                  {editable && (
                    <div className={css.destinations}>
                      {lanes
                        .filter((dest) => canMove(plan, index, dest))
                        .map((dest) => (
                          <button
                            type="button"
                            key={dest}
                            disabled={pending}
                            aria-label={`Move step ${index + 1} to ${titles[dest]}`}
                            onClick={() =>
                              onMove({ revision, index, to: dest })
                            }
                          >
                            → {titles[dest]}
                          </button>
                        ))}
                    </div>
                  )}
                </article>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
