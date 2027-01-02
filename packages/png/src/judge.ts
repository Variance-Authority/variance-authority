/**
 * Every policy's verdict on two images, in one scan. The scan is Rust,
 * `native/src/lib.rs`, compiled to a WebAssembly module that Node and a browser
 * both load; this file lays out its memory and reads the answer back.
 */

import { type DiffPolicy, SEVERITY_LEVELS, STRONG_GRADE } from '@variance-authority/raster';
import { limitOf } from './delta.js';
import { JUDGE_MODULE } from './judge-module.js';
import type { DecodedImage } from './mask.js';

/** What a scan writes besides the counts. */
export interface JudgeOutput {
  /** One byte per pixel where this policy (by index) counted a difference: its grade ({@link SEVERITY_LEVELS}). */
  readonly mask?: number;
  /** `pixelmatch`'s own picture, for this policy (by index), a faint changed pixel drawn {@link FAINT}. */
  readonly picture?: { readonly policy: number; readonly diffMask: boolean };
}

/** The colour the picture draws a faint changed pixel in: red, paler than an inserted row's tint, so the two read apart. */
export const FAINT = [255, 190, 190] as const;

export interface Judged {
  /** Pixels each policy called different, in the order the policies came. */
  readonly changed: number[];
  readonly mask?: Uint8Array;
  readonly picture?: Uint8Array;
}

/** Columns `from` up to `to`, and for each after row the before row it shows there. */
export interface SourceStrip {
  readonly from: number;
  readonly to: number;
  readonly source: ArrayLike<number>;
}

/**
 * Judge `after` against `before` on the after image's canvas.
 *
 * Each strip's `source[y]` is the before row that shows after row `y`'s content
 * across the strip's columns, or `-1` for a row with no partner, which is
 * compared with itself and so counts nothing; the caller marks it. The strips
 * tile the width. Without them the two are compared position by position and
 * must already be the same size.
 */
export function judgeRows(
  before: DecodedImage,
  after: DecodedImage,
  strips: readonly SourceStrip[] | undefined,
  policies: readonly DiffPolicy[],
  output: JudgeOutput = {},
): Judged {
  const { width, height } = after;
  const size = width * height;
  const sources = strips ?? [{ from: 0, to: width, source: Array.from({ length: height }, (_, y) => y) }];

  const { memory, judge, __heap_base } = loaded();

  // Widest element first, so every block is aligned. The module's own stack is below the heap.
  let end = Math.ceil(__heap_base.value / 16) * 16;
  const room = (length: number): number => {
    const at = end;
    end += length;
    return at;
  };
  const limitsAt = room(policies.length * 16);
  const gradesAt = room(SEVERITY_LEVELS.length * 8);
  const jobAt = room(JOB_WORDS * 4);
  const stripsAt = room(sources.length * (height + 2) * 4);
  const changedAt = room(policies.length * 4);
  const beforeAt = room(before.width * before.height * 4);
  const afterAt = room(size * 4);
  const pictureAt = room(output.picture === undefined ? 0 : size * 4);
  const maskAt = room(output.mask === undefined ? 0 : size);
  const missing = Math.ceil((end - memory.buffer.byteLength) / PAGE);
  if (missing > 0) memory.grow(missing);

  const { buffer } = memory;
  new Float64Array(buffer, limitsAt).set(
    policies.flatMap(({ threshold, includeAA }) => [limitOf(threshold), includeAA ? 1 : 0]),
  );
  new Float64Array(buffer, gradesAt).set(SEVERITY_LEVELS.map(limitOf));
  const table = new Int32Array(buffer, stripsAt);
  sources.forEach(({ from, to, source }, index) => {
    table.set([from, to], index * (height + 2));
    table.set(source, index * (height + 2) + 2);
  });
  const all = new Uint8Array(buffer);
  all.set(before.data, beforeAt);
  all.set(after.data, afterAt);
  // The last call's answers may lie here.
  all.fill(0, changedAt, beforeAt);
  all.fill(0, pictureAt, end);
  // `Job` in `native/src/lib.rs`, field for field.
  new Uint32Array(buffer, jobAt, JOB_WORDS).set([
    width, beforeAt, before.height, afterAt, height,
    stripsAt, sources.length,
    limitsAt, policies.length, gradesAt, SEVERITY_LEVELS.length,
    changedAt, output.mask ?? -1, maskAt,
    output.picture?.policy ?? -1, pictureAt, output.picture?.diffMask ? 1 : 0,
    new Uint32Array(new Uint8Array([...FAINT, 255]).buffer)[0]!, STRONG_GRADE - 1,
  ]);
  judge(jobAt);

  return {
    changed: [...new Uint32Array(buffer, changedAt, policies.length)],
    ...(output.mask === undefined ? {} : { mask: all.slice(maskAt, maskAt + size) }),
    ...(output.picture === undefined ? {} : { picture: all.slice(pictureAt, pictureAt + size * 4) }),
  };
}

interface Exports {
  readonly memory: WebAssembly.Memory;
  readonly judge: (job: number) => void;
  readonly __heap_base: WebAssembly.Global;
}

const JOB_WORDS = 19;
const PAGE = 65536;

let module: WebAssembly.Module | undefined;
let last: WeakRef<Exports> | undefined;

/**
 * The instance the last call used, while it is still there. Memory touched once
 * is half the cost of a tall page, so the next pair finds it warm; held weakly,
 * because a module's memory never shrinks and a tall page takes hundreds of megabytes.
 */
function loaded(): Exports {
  const kept = last?.deref();
  if (kept !== undefined) return kept;
  module ??= new WebAssembly.Module(Uint8Array.from(atob(JUDGE_MODULE), (char) => char.charCodeAt(0)));
  const exports = new WebAssembly.Instance(module).exports as unknown as Exports;
  last = new WeakRef(exports);
  return exports;
}
