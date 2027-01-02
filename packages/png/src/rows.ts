/**
 * Two columns of rows paired: the shortest edit between their runs of
 * identical rows, laid out as which before row each after row shows. The
 * pairing is Rust, `native/src/pairing.rs`; this file hands it the pixels and
 * reads its answer back.
 */

import type { RowSpan } from '@variance-authority/raster';
import type { PairedRows } from './align.js';
import { heapOf, limitOf, loaded, reach } from './judge.js';
import type { DecodedImage } from './mask.js';

/**
 * A pairing of two columns of rows, and what it and position leave differing.
 *
 * `paired` counts every pixel that differs exactly between the rows it pairs,
 * and every pixel of a row it leaves unpaired, inserted or removed, white or not,
 * since an inserted row is marked in full and a removal is weighed by its rows
 * times the width. Charging a removed white row nothing would let a pairing
 * remove one, grow a run one row lower and shift everything between for free.
 * `positional` counts on the union box, every pixel that differs from the row at
 * the same height, white where an image has no row. It stops counting once it
 * passes `paired`. Rows in the shared head are equal under both and are not read.
 */
export interface Weighed {
  readonly rows: PairedRows;
  readonly paired: number;
  readonly positional: number;
}

export function pairWords(
  was: Uint32Array,
  now: Uint32Array,
  beforeHeight: number,
  afterHeight: number,
  width: number,
  limit: number,
  threshold: number,
): Weighed {
  const { memory, pair, __heap_base } = loaded();
  const beforeAt = heapOf(__heap_base);
  const afterAt = beforeAt + was.byteLength;
  const free = afterAt + now.byteLength;
  reach(memory, free);
  const words = new Uint32Array(memory.buffer);
  words.set(was, beforeAt / 4);
  words.set(now, afterAt / 4);
  const at = pair(beforeAt, beforeHeight, afterAt, afterHeight, width, limit, limitOf(threshold), free);

  // Read anew: the pairing may have grown the memory, which detaches the view above.
  const [paired, positional, ...counts] = new Uint32Array(memory.buffer, at, 8) as unknown as Counts;
  const [inserted, removed, shifted, grown, shrunk, rewritten] = counts;
  let next = at + 32;
  const numbers = (count: number): Int32Array => {
    const from = next;
    next += count * 4;
    return new Int32Array(memory.buffer, from, count);
  };
  const spans = <Span>(count: number, size: number, read: (fields: Int32Array) => Span): Span[] => {
    const all = numbers(count * size);
    return Array.from({ length: count }, (_, index) => read(all.subarray(index * size, (index + 1) * size)));
  };
  const span = ([from, to]: Int32Array): RowSpan => ({ from: from!, to: to! });
  const lost = ([from, to, place]: Int32Array): Lost => ({ from: from!, to: to!, at: place! });
  const rows = {
    source: numbers(afterHeight).slice(),
    inserted: spans(inserted, 2, span),
    removed: spans(removed, 3, lost),
    shifted: spans(shifted, 3, ([from, to, by]) => ({ from: from!, to: to!, by: by! })),
    grown: spans(grown, 2, span),
    shrunk: spans(shrunk, 3, lost),
    rewritten: spans(rewritten, 5, (fields) => {
      const [before, after] = [span(fields), span(fields.subarray(2))];
      const foot = Math.min(before.to - before.from, after.to - after.from);
      return { before, after, differing: fields[4]! / (foot * width) };
    }),
  };
  return { rows, paired, positional };
}

type Counts = [paired: number, positional: number, ...spans: [number, number, number, number, number, number]];
type Lost = RowSpan & { readonly at: number };

/**
 * Whether the pairing leaves fewer pixels differing than position does.
 *
 * The shortest edit counts runs, not pixels. Where a line changed in place, a
 * row beside it that matches a row at another height is a shorter edit than the
 * substitution, and pairing on it shifts everything around it: a mark that went
 * from beside two lines of text becomes two whole lines compared against their
 * neighbours. So the pairing is weighed by what it leaves for the comparison
 * ({@link Weighed}). A tie goes to whichever moved nothing: the pairing when it
 * shifted no row and only says where rows came or went, else position.
 */
export function explains({ rows, paired, positional }: Weighed): boolean {
  return paired < positional || (paired === positional && rows.shifted.length === 0);
}

/** The pixels that differ between two rows, in columns `from` up to `to`. */
export function differingIn(
  left: Uint32Array,
  leftRow: number,
  right: Uint32Array,
  rightRow: number,
  width: number,
  from: number,
  to: number,
): number {
  const l = leftRow * width;
  const r = rightRow * width;
  let count = 0;
  for (let x = from; x < to; x += 1) if (left[l + x] !== right[r + x]) count += 1;
  return count;
}

/**
 * The pixels as one 32-bit word each, without a copy when the bytes allow it.
 * A fully transparent pixel reads as 0 whatever colour it carries: a kept WebP
 * drops that colour, no comparison sees it, so neither may a row's identity.
 * The words are little-endian, so alpha is the top byte.
 */
export function wordsOf({ width, height, data }: DecodedImage): Uint32Array {
  const { memory, clear, __heap_base } = loaded();
  const at = heapOf(__heap_base);
  const size = width * height;
  reach(memory, at + size * 4);
  new Uint8Array(memory.buffer).set(data.subarray(0, size * 4), at);
  // Never written over the caller's pixels: what is cleared is the module's copy.
  const cleared = clear(at, size) !== 0;
  if (cleared || data.byteOffset % 4 !== 0) return new Uint32Array(memory.buffer, at, size).slice();
  return new Uint32Array(data.buffer, data.byteOffset, size);
}
