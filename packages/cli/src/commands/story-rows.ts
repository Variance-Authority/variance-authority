/** What the ranked answers of `variance story`, `--repeats`, `--growth` and `--amplifiers`, share: how many rows are shown, how they line up, and their json. */

/** Rows an answer shows at most, the furthest first; the rest are counted. */
export const SHOWN = 20;

/** The rows shown, and how many were left out. */
export function shownOf<Row>(rows: readonly Row[]): { readonly shown: readonly Row[]; readonly rest: number } {
  const shown = rows.slice(0, SHOWN);
  return { shown, rest: rows.length - shown.length };
}

/** How a call is read, said in the `--growth` and `--amplifiers` answers: both walk the same stack of frames over a tape and the returns recorded beside it. */
export const CALL_LIMIT =
  'a call is nested as it ran where its return is recorded; one that threw, or of an unnamed, async or generator function or one under a finally, counts as returned once another function runs and the story never comes back to it, so a call made after it may be charged to it or to a caller below it, which a row names as through that function or directly; and a function nothing instrumented called, such as a test in a file the run did not instrument, is called by the runner';

/** A count and its noun, singular where the count is one. */
export const some = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** How wide a column of `cells` is. */
export const widthOf = <Cell>(cells: readonly Cell[], of: (cell: Cell) => string): number => Math.max(...cells.map((cell) => of(cell).length));

/**
 * The rows shown, with the count of all of them in `counts`, how many were left out, and what a row can hold that is
 * not its own. Where `all` is given, `rows` are already the ones shown, of `all`.
 */
export function rowsJson(counts: object, rows: readonly unknown[], limit: string, all?: number): unknown {
  const { shown, rest } = all === undefined ? shownOf(rows) : { shown: rows, rest: all - rows.length };
  return { ...counts, found: shown, ...(rest > 0 ? { more: rest } : {}), limit };
}
