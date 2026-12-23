/**
 * Whether one recorded test ran a line, read off the regions of the module that
 * holds it: what `ask grep --test` marks each matching line by.
 */

// compass: variance-authority.reach.relations

import type { NativeRanModule, NativeRanRegion } from './native-journeys.js';
import { blocksChargedAt, blocksHolding } from './test-selection/blocks-around.js';
import type { RegionLines } from './test-selection/region-layout.js';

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
  const held = blocksHolding(blocks, line);
  const span = (region: NativeRanRegion): number => region.end - region.line;
  const innermost = held.innermost.map(({ region }) => region);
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
  // `covering --line` charges a line that opens a region to the enclosing one
  // too: safe for choosing tests, wrong here, so it only says the rest ran.
  const charged = blocksChargedAt(blocks, line);
  const region = held.holding
    .map(({ region }) => region)
    .filter((region) => !region.entered)
    .reduce((best, region) => (span(region) > span(best) ? region : best));
  return { region, partly: charged.some(({ region }) => region.entered) };
}

interface RanBlock extends RegionLines {
  readonly region: NativeRanRegion;
}

/** The regions of `module` as blocks: one list per module, by which its layout is kept. */
function blocksOf(module: NativeRanModule): readonly RanBlock[] {
  let blocks = blocksPerModule.get(module);
  if (blocks === undefined) {
    blocks = module.regions.map((region) => ({
      region, kind: region.kind, startLine: region.line, endLine: region.end, source: region.source, function: region.function ?? undefined,
    }));
    blocksPerModule.set(module, blocks);
  }
  return blocks;
}

const blocksPerModule = new WeakMap<NativeRanModule, readonly RanBlock[]>();
