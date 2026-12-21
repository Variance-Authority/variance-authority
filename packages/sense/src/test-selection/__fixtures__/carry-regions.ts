/**
 * The regions of a walk's subject and the labels that name them: a
 * `hit('label')` call stands in the innermost region whose lines hold it.
 *
 * A walk asks for these at every step, over every region, so each is one pass
 * over the regions: a label search per region is a square in them.
 */

import { instrument } from '../../instrument/index.js';
import { coverageBlocks } from '../coverage-rows.js';
import type { CoverageBlock } from '../coverage.js';
import { sourceLines } from '../source-lines.js';

/** The file every walk edits. */
export const SUBJECT = 'src/subject.ts';

/** A region of the subject's text as a run records it, with the labels that stand in it. */
export interface Region {
  readonly block: Omit<CoverageBlock, 'testFiles'>;
  readonly labels: readonly string[];
}

/** The regions of `text`, each with the labels whose `hit` call stands in its lines. */
export function regionsOf(text: string): readonly Region[] {
  const extentOf = sourceLines(text, undefined, SUBJECT);
  const blocks = coverageBlocks(instrument(text, SUBJECT, SUBJECT)!.blocks, { text, extentOf });
  // In text order, so the labels standing in a block's lines are one run of them.
  const labelled = [...text.matchAll(/hit\('([^']+)'\)/gu)].map((match) => ({ label: match[1]!, line: extentOf(match.index, match.index)![0] }));
  const from = (line: number): number => {
    let low = 0;
    for (let high = labelled.length; low < high;) {
      const middle = (low + high) >>> 1;
      if (labelled[middle]!.line < line) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return blocks.map(({ testFiles: _testFiles, ...block }) => ({
    block,
    labels: block.startLine === undefined
      ? []
      : labelled.slice(from(block.startLine), from(block.endLine! + 1)).map(({ label }) => label),
  }));
}

/**
 * The label of each region, at its index: the region a label names is the
 * innermost one its `hit` call stands in. The module's own label is the one its
 * top-level statement hits.
 */
export function regionLabels(regions: readonly Region[]): readonly (string | undefined)[] {
  const inner = new Map<number, Region[]>();
  for (const region of regions) {
    const { owner } = region.block;
    if (owner === undefined) continue;
    const children = inner.get(owner);
    if (children === undefined) inner.set(owner, [region]);
    else children.push(region);
  }
  // The labels standing in the regions a region owns, at any depth.
  const nested = new Map<number, ReadonlySet<string>>();
  const nestedIn = (region: Region): ReadonlySet<string> => {
    const { ordinal } = region.block;
    let found = nested.get(ordinal);
    if (found === undefined) {
      const labels = new Set<string>();
      for (const child of inner.get(ordinal) ?? []) {
        for (const label of child.labels) labels.add(label);
        for (const label of nestedIn(child)) labels.add(label);
      }
      nested.set(ordinal, labels);
      found = labels;
    }
    return found;
  };
  return regions.map((region) => {
    const taken = nestedIn(region);
    return region.labels.find((label) => !taken.has(label));
  });
}

/**
 * The label of the first region at each key `keyOf` gives its block, as a
 * search of the regions from the top would find it.
 */
export function labelsBy(
  regions: readonly Region[],
  keyOf: (block: Region['block']) => string,
): ReadonlyMap<string, string | undefined> {
  const labels = regionLabels(regions);
  const found = new Map<string, string | undefined>();
  for (const [at, { block }] of regions.entries()) {
    const key = keyOf(block);
    if (!found.has(key)) found.set(key, labels[at]);
  }
  return found;
}
