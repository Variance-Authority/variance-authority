/**
 * Every policy's verdict on two images, in one scan, and the colour distance it
 * is made of. Both are Rust, `native/src/lib.rs`, compiled to a WebAssembly
 * module that Node and a browser both load; this file lays out its memory and
 * reads the answer back.
 */

import { type DiffPolicy, SEVERITY_LEVELS, isFaint } from '@variance-authority/raster';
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

/** `pixelmatch`'s own colour for a changed pixel. */
const RED = [255, 0, 0] as const;

/** The squared YIQ distance past which a pixel differs under `threshold`: `pixelmatch`'s `35215 · threshold²`. */
export function limitOf(threshold: number): number {
  return 35215 * threshold * threshold;
}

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
 * marked in full under every policy, its picture the dimmed after row tinted
 * red. The strips tile the width. Without them the two are compared position by
 * position and must already be the same size. Each image holds four bytes a
 * pixel, which `judgeImages` has checked.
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

  // Widest element first, so every block is aligned.
  let end = heapOf(__heap_base);
  const room = (length: number): number => {
    const at = end;
    end += length;
    return at;
  };
  const limitsAt = room(policies.length * 16);
  const gradesAt = room(SEVERITY_LEVELS.length * 8);
  const jobAt = room(JOB_WORDS * 4);
  const coloursAt = room(SEVERITY_LEVELS.length * 4);
  const stripsAt = room(sources.length * (height + 2) * 4);
  const changedAt = room(policies.length * 4);
  const beforeAt = room(before.width * before.height * 4);
  const afterAt = room(size * 4);
  const pictureAt = room(output.picture === undefined ? 0 : size * 4);
  const maskAt = room(output.mask === undefined ? 0 : size);
  reach(memory, end);

  const { buffer } = memory;
  new Float64Array(buffer, limitsAt).set(
    policies.flatMap(({ threshold, includeAA }) => [limitOf(threshold), includeAA ? 1 : 0]),
  );
  new Float64Array(buffer, gradesAt).set(SEVERITY_LEVELS.map(limitOf));
  new Uint8Array(buffer, coloursAt).set(SEVERITY_LEVELS.flatMap((_, index) => [...(isFaint(index + 1) ? FAINT : RED), 255]));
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
    output.picture?.policy ?? -1, pictureAt, output.picture?.diffMask ? 1 : 0, coloursAt,
  ]);
  judge(jobAt);

  return {
    changed: [...new Uint32Array(buffer, changedAt, policies.length)],
    ...(output.mask === undefined ? {} : { mask: all.slice(maskAt, maskAt + size) }),
    ...(output.picture === undefined ? {} : { picture: all.slice(pictureAt, pictureAt + size * 4) }),
  };
}

/** Pairs of pixels to measure, each pixel a word of its image's bytes. */
export interface PixelPairs {
  readonly first: Uint32Array;
  readonly second: Uint32Array;
  /** Each pair's byte offset on its canvas, where `pixelmatch` reads the checkerboard behind a translucent pixel. */
  readonly positions: Uint32Array;
}

/**
 * The squared YIQ distance (Kotsarenko and Ramos) of the first `count` pairs,
 * which {@link limitOf} turns a threshold into a limit on. The answer lies in
 * the module's memory: read it before the next call, which writes over it.
 */
export function distances({ first, second, positions }: PixelPairs, count: number): Float64Array {
  const { memory, distances: measure, __heap_base } = loaded();
  const outAt = heapOf(__heap_base);
  const firstAt = outAt + count * 8;
  const secondAt = firstAt + count * 4;
  const positionsAt = secondAt + count * 4;
  reach(memory, positionsAt + count * 4);
  const words = new Uint32Array(memory.buffer);
  words.set(first.subarray(0, count), firstAt / 4);
  words.set(second.subarray(0, count), secondAt / 4);
  words.set(positions.subarray(0, count), positionsAt / 4);
  measure(firstAt, secondAt, positionsAt, count, outAt);
  return new Float64Array(memory.buffer, outAt, count);
}

/** Where the module's own data and stack end, aligned for any element. */
export const heapOf = (base: WebAssembly.Global): number => Math.ceil(base.value / 16) * 16;

export function reach(memory: WebAssembly.Memory, end: number): void {
  const missing = Math.ceil((end - memory.buffer.byteLength) / PAGE);
  if (missing > 0) memory.grow(missing);
}

interface Exports {
  readonly memory: WebAssembly.Memory;
  readonly judge: (job: number) => void;
  readonly distances: (first: number, second: number, positions: number, count: number, out: number) => void;
  readonly identical: (before: number, after: number, count: number) => number;
  readonly clear: (pixels: number, count: number) => number;
  readonly align: (
    before: number,
    beforeHeight: number,
    after: number,
    afterHeight: number,
    width: number,
    limit: number,
    forgiven: number,
    countsAa: number,
    free: number,
  ) => number;
  readonly __heap_base: WebAssembly.Global;
}

const JOB_WORDS = 18;
const PAGE = 65536;

let module: WebAssembly.Module | undefined;
let last: WeakRef<Exports> | undefined;

/**
 * The instance the last call used, while it is still there. Memory touched once
 * is half the cost of a tall page, so the next pair finds it warm; held weakly,
 * because a module's memory never shrinks and a tall page takes hundreds of megabytes.
 */
export function loaded(): Exports {
  const kept = last?.deref();
  if (kept !== undefined) return kept;
  module ??= new WebAssembly.Module(Uint8Array.from(atob(JUDGE_MODULE), (char) => char.charCodeAt(0)));
  const exports = new WebAssembly.Instance(module).exports as unknown as Exports;
  last = new WeakRef(exports);
  return exports;
}
