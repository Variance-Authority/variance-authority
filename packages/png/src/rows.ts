/**
 * The rows of two images paired, whole or strip by strip. That is Rust,
 * `native/src/strips.rs` over `native/src/pairing.rs`; this file hands it the
 * pixels and reads its answer back.
 */

import type { RowSpan } from '@variance-authority/raster';
import type { AlignedStrip, RowPolicy } from './align.js';
import { padTo } from './canvas.js';
import { heapOf, limitOf, loaded, reach } from './judge.js';
import type { DecodedImage } from './mask.js';

/** The strips two images of one width pair in, left to right; none where position explains them as well. */
export function pairedStrips(before: DecodedImage, after: DecodedImage, limit: number, policy: RowPolicy): AlignedStrip[] {
  const { memory, align, __heap_base } = loaded();
  // Each row past an image's foot is weighed against the white it is judged on.
  const height = Math.max(before.height, after.height);
  const was = wordsOf(padTo(before, after.width, height));
  const now = wordsOf(padTo(after, after.width, height));
  const beforeAt = heapOf(__heap_base);
  const afterAt = beforeAt + was.byteLength;
  const free = afterAt + now.byteLength;
  reach(memory, free);
  const words = new Uint32Array(memory.buffer);
  words.set(was, beforeAt / 4);
  words.set(now, afterAt / 4);
  const forgiven = limitOf(policy.threshold);
  // An address past 2 GiB comes back negative.
  const at = align(beforeAt, before.height, afterAt, after.height, after.width, limit, forgiven, policy.includeAA ? 1 : 0, free) >>> 0;

  // Read anew: the pairing may have grown the memory, which detaches the view above.
  const answer = new Int32Array(memory.buffer, at);
  let next = 1;
  const numbers = (count: number): Int32Array => answer.subarray(next, (next += count));
  const spans = <Span>(count: number, size: number, read: (fields: Int32Array) => Span): Span[] =>
    Array.from({ length: count }, () => read(numbers(size)));
  return Array.from({ length: answer[0]! }, () => {
    const [from, to, inserted, removed, shifted, grown, shrunk, rewritten] = numbers(8) as unknown as Header;
    return {
      from,
      to,
      source: numbers(after.height).slice(),
      inserted: spans(inserted, 2, span),
      removed: spans(removed, 3, lost),
      shifted: spans(shifted, 3, ([first, last, by]) => ({ from: first!, to: last!, by: by! })),
      grown: spans(grown, 2, span),
      shrunk: spans(shrunk, 3, lost),
      rewritten: spans(rewritten, 6, (fields) => {
        const [before, after] = [span(fields), span(fields.subarray(2))];
        return { before, after, differing: fields[4]! / fields[5]! };
      }),
    };
  });
}

/** A strip's columns, then how many spans of each kind it has. */
type Header = [number, number, number, number, number, number, number, number];

const span = ([from, to]: Int32Array): RowSpan => ({ from: from!, to: to! });
const lost = ([from, to, at]: Int32Array): RowSpan & { readonly at: number } => ({ from: from!, to: to!, at: at! });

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
