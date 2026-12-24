// Text is untrusted. Shortcuts only suggest a positional field to read, never a value to save.
export type Position = { first: string; second: string };
export function cellAt(line: string, part: string): Position | undefined {
  const row = /^\[\/([\p{L}\d_ -]{1,31})\/row\[([1-9]\d{0,6})\]\] /u.exec(line);
  const cell = /^([A-Z]{1,3})([1-9]\d{0,6})=/.exec(part);
  if (
    !row ||
    !cell ||
    row[2] !== cell[2] ||
    Number(row[2]) > 1048576 ||
    (cell[1]!.length === 3 && cell[1]! > "XFD")
  )
    return;
  return { first: row[1]!, second: cell[1]! + cell[2]! };
}
export function paragraphAt(line: string): Position | undefined {
  const p = /^\[\/body\/p\[([1-9]\d{0,4})\]\] /.exec(line);
  if (p) return { first: p[1]!, second: "1" };
}
export function slideAt(line: string): Position | undefined {
  const p = /^=== \/slide\[([1-9]\d{0,4})\] ===$/.exec(line);
  if (p) return { first: p[1]!, second: "1" };
}
