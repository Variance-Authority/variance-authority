// compass: variance-authority.reach.crossings
/** How the rows of a record are read: whose a row is, and which sets of tests entered a region. */

/** `value`, or undefined where it is the format's word for none. */
export const unless = (value: number | undefined, none: number): number | undefined => (value === none ? undefined : value);

/** A flag as a word. */
export const yes = (value: boolean | number): string => (value ? 'yes' : 'no');

/** The owner of `row`, among owners whose rows begin at `offsets`. */
export function ownerOf(offsets: ArrayLike<number>, row: number): number {
  let low = 0;
  let high = offsets.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (offsets[middle]! <= row) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** The whole numbers from `from` up to `to`. */
export const span = (from: number, to: number): Uint32Array => Uint32Array.from({ length: Math.max(to - from, 0) }, (_, at) => from + at);

/** An answer by number, worked out once for each. */
export function each<T>(read: (at: number) => T): (at: number) => T {
  const held = new Map<number, T>();
  return (at) => {
    if (!held.has(at)) held.set(at, read(at));
    return held.get(at)!;
  };
}

/** A set of rows, by the id of the set a region was given. */
export interface Sets {
  readonly size: number;
  has(set: number, member: number): boolean;
  count(set: number): number;
  members(set: number): Uint32Array;
}

/** The regions `member` entered: a set is asked once, however many regions hold it. */
export function entered(sets: Sets, regions: ArrayLike<number>, member: number): Uint32Array {
  const holds = each((set) => sets.has(set, member));
  const rows: number[] = [];
  for (let row = 0; row < regions.length; row += 1) if (holds(regions[row]!)) rows.push(row);
  return Uint32Array.from(rows);
}

/** How many regions each of `members` rows entered. */
export function enteredCounts(sets: Sets, regions: ArrayLike<number>, members: number): Uint32Array {
  const held = new Uint32Array(sets.size);
  for (let row = 0; row < regions.length; row += 1) held[regions[row]!]! += 1;
  const counts = new Uint32Array(members);
  held.forEach((regionsHeld, set) => {
    if (regionsHeld > 0) for (const member of sets.members(set)) counts[member]! += regionsHeld;
  });
  return counts;
}
