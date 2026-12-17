/** What the ranked answers of `variance story`, `--repeats` and `--growth`, share: how many rows are shown, how they line up, and their json. */

/** Rows an answer shows at most, the furthest first; the rest are counted. */
export const SHOWN = 20;

/** The rows shown, and how many were left out. */
export function shownOf<Row>(rows: readonly Row[]): { readonly shown: readonly Row[]; readonly rest: number } {
  const shown = rows.slice(0, SHOWN);
  return { shown, rest: rows.length - shown.length };
}

/** How wide a column of `cells` is. */
export const widthOf = <Cell>(cells: readonly Cell[], of: (cell: Cell) => string): number => Math.max(...cells.map((cell) => of(cell).length));

/** The rows shown, with the count of all of them in `counts`, how many were left out, and what a row can hold that is not its own. */
export function rowsJson(counts: object, rows: readonly unknown[], limit: string): unknown {
  const { shown, rest } = shownOf(rows);
  return { ...counts, found: shown, ...(rest > 0 ? { more: rest } : {}), limit };
}
