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
  'a return matched to a function entry keeps that call on the stack until it returns. Where the story cannot match a return, it infers when the call ended from later visits. An inferred call may be charged to a caller below it, which a row names as through that function or directly. A function nothing instrumented called is called by the runner';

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
