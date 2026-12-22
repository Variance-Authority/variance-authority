/** The first of `length` places where `holds` is true, given it stays true after. */
export function firstAt(length: number, holds: (at: number) => boolean): number {
  let [low, high] = [0, length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (holds(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}

/**
 * The rows whose span meets one asked for, in the order they start: kept with
 * how far any row up to each reaches, so the search starts at the first that
 * can meet it.
 */
export function rowsOver<Row>(rows: readonly Row[], start: (row: Row) => number, end: (row: Row) => number): (from: number, to: number) => readonly Row[] {
  const held = [...rows].sort((one, other) => start(one) - start(other));
  let furthest = -Infinity;
  const reach = held.map((row) => (furthest = Math.max(furthest, end(row))));
  return (from, to) => {
    const met: Row[] = [];
    for (let at = firstAt(held.length, (row) => reach[row]! >= from); at < held.length && start(held[at]!) <= to; at += 1) {
      if (end(held[at]!) >= from) met.push(held[at]!);
    }
    return met;
  };
}
