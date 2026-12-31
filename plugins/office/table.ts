import type { Grid } from "./contract.ts";

export type Cell = Grid["cells"][number];
export type Sort = { column: string; descending: boolean };
export type Filter = { query: string; column: string; kind: string };
const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/;
function compare(a: string, b: string) {
  const x = decimal.test(a) && Number.isFinite(Number(a));
  const y = decimal.test(b) && Number.isFinite(Number(b));
  if (x && y) return Number(a) - Number(b);
  if (x !== y) return x ? -1 : 1;
  return collator.compare(a, b);
}

// Keep sparse coordinates: no expansion of empty ranges, no renumbering on sort.
export function tableRows(grid: Grid, filter: Filter, sort?: Sort) {
  const columns = new Set<string>();
  const rows = new Map<number, Map<string, Cell>>();
  const matches = new Set<number>();
  const query = filter.query.trim().toLowerCase();
  for (const cell of grid.cells) {
    const { row, column, value, formula, comment } = cell;
    columns.add(column);
    if (!rows.has(row)) rows.set(row, new Map());
    rows.get(row)!.set(column, cell);
    if (filter.column && filter.column !== column) continue;
    if (filter.kind === "formula" && formula === undefined) continue;
    if (filter.kind === "comment" && !comment) continue;
    if (
      !query ||
      [value, formula ? `=${formula}` : undefined, comment].some((v) =>
        v?.toLowerCase().includes(query),
      )
    )
      matches.add(row);
  }
  const visible = [...matches].sort((a, b) => {
    if (sort) {
      const x = rows.get(a)!.get(sort.column)?.value ?? "";
      const y = rows.get(b)!.get(sort.column)?.value ?? "";
      if (x === "" || y === "") return x ? -1 : y ? 1 : a - b;
      const order = compare(x, y);
      if (order) return sort.descending ? -order : order;
    }
    return a - b;
  });
  return {
    columns: [...columns].sort(
      (a, b) => a.length - b.length || a.localeCompare(b),
    ),
    rows,
    visible,
  };
}
