// compass: variance-authority.reach.crossings
/** What a picture and its tables are made of: tables read a row at a time, and the one thing looked at by itself. Nothing here knows the record. */

/** What a cell holds; undefined where the record does not say. */
export type Cell = string | number | undefined;

/** A stretch of a clock, and what it is made of, in percent of the whole. */
export interface Bar {
  readonly left: number;
  readonly width: number;
  readonly title: string;
  readonly parts: readonly { readonly name: string; readonly share: number }[];
}

export interface Column {
  readonly name: string;
  at(row: number): Cell;
  /** How a number is written: a duration, an instant, or itself where absent. */
  readonly as?: 'ms' | 'time';
  /** The address a cell opens, without its `#`. */
  link?(row: number): string | undefined;
  /** Drawn in place of the value, which is what the column sorts by. */
  bar?(row: number): Bar | undefined;
}

/** Every row of one thing the record holds; a row is read when it is asked for. */
export interface Table {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly count: number;
  readonly columns: readonly Column[];
}

/** One thing looked at by itself: its facts, the tables about it, and text the record keeps as it is. */
export interface Detail {
  readonly title: string;
  readonly facts: readonly (readonly [name: string, value: Cell, as?: Column['as']])[];
  readonly tables: readonly Table[];
  /** Drawn under the facts, where it is more than tables. */
  element?(): HTMLElement;
}

/** `table`'s `rows` alone, in that order. */
export function rowsOf(table: Table, rows: ArrayLike<number>, named: Pick<Table, 'id' | 'label' | 'hint'>): Table {
  const pick = (column: Column): Column => ({
    name: column.name,
    at: (row) => column.at(rows[row]!),
    ...(column.as === undefined ? {} : { as: column.as }),
    ...(column.link === undefined ? {} : { link: (row: number) => column.link!(rows[row]!) }),
    ...(column.bar === undefined ? {} : { bar: (row: number) => column.bar!(rows[row]!) }),
  });
  return { ...named, count: rows.length, columns: table.columns.map(pick) };
}

/** A table of what is already values: one array of cells to a row. */
export function listed(named: Pick<Table, 'id' | 'label' | 'hint'>, names: readonly string[], rows: readonly (readonly Cell[])[]): Table {
  return { ...named, count: rows.length, columns: names.map((name, at) => ({ name, at: (row) => rows[row]?.[at] })) };
}

/** An address: what kind of thing, and which one. */
export const address = (kind: string, key: string | number): string => `${kind}/${encodeURIComponent(String(key))}`;

/** A value read once, when it is first asked for. */
export function once<T>(read: () => T): () => T {
  let held: { readonly value: T } | undefined;
  return () => (held ??= { value: read() }).value;
}

/** Rows gathered by what they are called. */
export function gathered(count: number, name: (row: number) => string): Map<string, number[]> {
  const held = new Map<string, number[]>();
  for (let row = 0; row < count; row += 1) {
    const key = name(row);
    const rows = held.get(key);
    if (rows === undefined) held.set(key, [row]);
    else rows.push(row);
  }
  return held;
}
