import { useEffect, useMemo, useRef, useState } from "react";
import type { Grid } from "./contract.ts";
import { tableRows, type Cell, type Sort } from "./table.ts";
import css from "./web.module.css";

const pageSize = 40;
const emptyFilter = { query: "", column: "", kind: "all" };
const formulaText = (cell: Cell) =>
  cell.formula ? `=${cell.formula}` : "(no expression stored in this cell)";

export function Sheet({
  grid,
  busy,
  select,
}: {
  grid: Grid;
  busy: boolean;
  select: (sheet: number) => void;
}) {
  const [filter, change] = useState(emptyFilter);
  const [sort, order] = useState<Sort>();
  const [formulas, show] = useState(false);
  const [page, move] = useState(0);
  const [selected, focus] = useState<Cell>();
  const details = useRef<HTMLDivElement>(null);
  useEffect(() => {
    details.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  const { columns, rows, visible } = useMemo(
    () => tableRows(grid, filter, sort),
    [grid, filter, sort],
  );
  const start = page * pageSize;
  const end = Math.min(start + pageSize, visible.length);
  function go(next: number) {
    move(next);
    focus(undefined);
  }
  function update(values: Partial<typeof filter>) {
    change({ ...filter, ...values });
    go(0);
  }
  function sortBy(column: string) {
    const current = sort?.column === column;
    order(
      current && sort.descending ? undefined : { column, descending: current },
    );
    go(0);
  }
  return (
    <section className={css.sheet} aria-label="Spreadsheet table">
      <div className={css.actions}>
        <select
          aria-label="Worksheet"
          disabled={busy}
          value={grid.sheet}
          onChange={(e) => select(Number(e.target.value))}
        >
          {grid.sheets.map((name, i) => (
            <option key={i} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
        <button aria-pressed={formulas} onClick={() => show(!formulas)}>
          {formulas ? "Show values" : "Show formulas"}
        </button>
      </div>
      <input
        type="search"
        aria-label="Filter rows"
        placeholder="Find values, formulas or comments"
        maxLength={200}
        value={filter.query}
        onChange={(e) => update({ query: e.target.value })}
      />
      <div className={css.actions}>
        <select
          aria-label="Filter column"
          value={filter.column}
          onChange={(e) => update({ column: e.target.value })}
        >
          <option value="">All columns</option>
          {columns.map((col) => (
            <option key={col} value={col}>
              Column {col}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by cell type"
          value={filter.kind}
          onChange={(e) => update({ kind: e.target.value })}
        >
          <option value="all">All cells</option>
          <option value="formula">With formulas</option>
          <option value="comment">With comments</option>
        </select>
        <button
          onClick={() => {
            update(emptyFilter);
            order(undefined);
          }}
        >
          Reset
        </button>
      </div>
      {grid.limited && (
        <strong>
          Partial preview. Filters and sorting cover only the cells and text
          shown.
        </strong>
      )}
      <small>
        Read-only · Select a cell for details. Column headings sort by stored
        value. Formula results can be missing or stale.
      </small>
      <div className={css.actions}>
        <span role="status">
          {visible.length
            ? `Showing ${start + 1}–${end} of ${visible.length} matches`
            : rows.size
              ? "No matching rows"
              : "No visible cells"}
        </span>
        {visible.length > pageSize && (
          <>
            <button disabled={!page} onClick={() => go(page - 1)}>
              Previous
            </button>
            <button
              disabled={end === visible.length}
              onClick={() => go(page + 1)}
            >
              Next
            </button>
          </>
        )}
      </div>
      {selected && (
        <div
          ref={details}
          key={selected.column + selected.row}
          className={css.original}
          aria-live="polite"
        >
          <strong>
            {selected.column}
            {selected.row}
          </strong>
          <p>
            {selected.formula !== undefined ? "Cached value" : "Value"}:{" "}
            {selected.value || "(empty)"}
          </p>
          {selected.formula !== undefined && (
            <p>Formula: {formulaText(selected)}</p>
          )}
          {selected.comment && <p>Comment: {selected.comment}</p>}
          <button onClick={() => focus(undefined)}>Close details</button>
        </div>
      )}
      {!!visible.length && (
        <div className={css.scrollTable} key={page}>
          <table aria-label={grid.sheets[grid.sheet - 1]}>
            <thead>
              <tr>
                <th scope="col">Row</th>
                {columns.map((col) => {
                  const direction =
                    sort?.column === col
                      ? sort.descending
                        ? "descending"
                        : "ascending"
                      : "none";
                  return (
                    <th key={col} scope="col" aria-sort={direction}>
                      <button
                        aria-label={`Sort column ${col}`}
                        onClick={() => sortBy(col)}
                      >
                        {col}{" "}
                        {direction === "none"
                          ? "↕"
                          : direction === "ascending"
                            ? "↑"
                            : "↓"}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.slice(start, end).map((row) => (
                <tr key={row}>
                  <th scope="row">{row}</th>
                  {columns.map((col) => {
                    const cell = rows.get(row)!.get(col);
                    return (
                      <td key={col}>
                        {cell && (
                          <button
                            aria-pressed={selected === cell}
                            onClick={() => focus(cell)}
                          >
                            {cell.formula !== undefined && (
                              <b aria-label="Formula">ƒx </b>
                            )}
                            {cell.comment && <b>Note </b>}
                            {formulas && cell.formula !== undefined
                              ? formulaText(cell)
                              : cell.value || "—"}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
