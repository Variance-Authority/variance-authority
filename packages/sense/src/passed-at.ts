/**
 * Whether one recorded test ran a line, read off the regions of the module that
 * holds it: what `ask grep --test` marks each matching line by.
 */

// compass: variance-authority.reach.relations

import type { NativeRanModule, NativeRanRegion } from './native-journeys.js';
import { blocksChargedAt, blocksRanOn } from './test-selection/blocks-around.js';
import type { RanLines } from './test-selection/region-layout.js';

/**
 * Where a test stands on one line: `undefined` when it ran the line; the
 * outermost `region` holding it that the test did not enter, with whether the
 * rest of the line ran; or, `unowned`, a region it did not enter on the lines
 * of a function it did, in a record that names no owners and so cannot say
 * whether the region is that function's.
 */
export type PassedAt =
  | { readonly region: NativeRanRegion; readonly partly: boolean }
  | { readonly unowned: NativeRanRegion; readonly beside: NativeRanRegion }
  | undefined;

/**
 * Where the test of `module` stands on `line`. It ran the line when an
 * innermost region holding it was entered, or none holds it; it passed it by
 * otherwise, in the outermost region holding it that it did not enter.
 */
export function passedAt(module: NativeRanModule, line: number): PassedAt {
  const blocks = blocksOf(module);
  const { innermost: inner, passed } = blocksRanOn(blocks, line);
  const innermost = inner.map(({ region }) => region);
  if (innermost.length === 0) return undefined;
  const ran = innermost.filter((region) => region.entered);
  const [beside] = ran;
  if (beside !== undefined) {
    if (module.ownersNamed) return undefined;
    // Without owners a region of a function's own lines is in no function, so
    // whether it is that function's guard or its neighbour is not known.
    const unowned = innermost.find((inner) => inner.kind !== 'function' && !inner.entered &&
      ran.every((outer) => outer.kind === 'function' && outer.line === inner.line && outer.end === inner.end));
    return unowned === undefined ? undefined : { unowned, beside };
  }
  // An innermost region was passed by, so one is.
  const { region } = passed!;
  // `covering --line` charges a line that opens a region to the enclosing one
  // too: safe for choosing tests, wrong here, so it only says the rest ran.
  return { region, partly: blocksChargedAt(blocks, line).some((block) => block.entered) };
}

interface RanBlock extends RanLines {
  readonly region: NativeRanRegion;
}

/** The regions of `module` as blocks: one list per module, by which its layout is kept. */
function blocksOf(module: NativeRanModule): readonly RanBlock[] {
  let blocks = blocksPerModule.get(module);
  if (blocks === undefined) {
    blocks = module.regions.map((region) => ({
      region, kind: region.kind, startLine: region.line, endLine: region.end, source: region.source,
      function: region.function ?? undefined, entered: region.entered,
    }));
    blocksPerModule.set(module, blocks);
  }
  return blocks;
}

const blocksPerModule = new WeakMap<NativeRanModule, readonly RanBlock[]>();
