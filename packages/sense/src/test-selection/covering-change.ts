// compass: variance-authority.reach.crossings
/**
 * A change read backwards, region by region: which cases went where it
 * changed, which were only carried in while the module loaded, and which
 * stopped before it.
 */
import type { Relations } from '@variance-authority/core/relate';
import { merged, outside, type LineRange } from './diff-lines.js';
import { firstAt } from './first-at.js';
import { regionAddresses } from './case-motion.js';
import type { LeftOutLines } from './region-effects.js';
import { ownedBlocks } from './shadowed.js';
import { stoppedIn } from './stopped.js';
import { NO_LINE } from './written-lines.js';
import { blockRecord, loadersOf, type CoveringTest, type ExecutionIndex, type ExecutionTest } from './reverse.js';

/**
 * One changed region, and what the recorded run has on it.
 *
 * `tests` and `passengers` are the same list split by the one distinction a
 * review turns on: a case that *called into* the region was exercising it, and a
 * case that was in it only because the module was evaluating was merely present
 * while it ran. Merging them would make every module-scope constant look as
 * watched as the function beneath it.
 *
 * An empty `tests` is the finding. The region changed and no case entered it by
 * a route it chose, which is the sentence a reviewer can act on — provided the
 * index is current, which this type cannot know and its reader has to say.
 */
export interface CoveringRegion {
  readonly kind: string;
  readonly name: string;
  readonly startLine: number;
  readonly endLine: number;
  /** Cases that called into the region, nearest first. */
  readonly tests: readonly CoveringTest[];
  /** The region ran while its module evaluated; see {@link ExecutionBlock.loaded}. */
  readonly loaded?: true;
  /**
   * Cases that were inside it only while its module was evaluating.
   *
   * Absent when the region ran during load and no file graph was given to name
   * who loaded it, or the graph named none of the recorded cases
   * ({@link ExecutionBlock.loaded}): some cases were carried in, and which ones
   * is a question this reading could not answer.
   */
  readonly passengers?: readonly CoveringTest[];
  /**
   * Cases that could have reached the region and stopped before entering it.
   * With no `tests`, a non-empty list makes the region a hole and an empty one
   * makes it unwalked. Absent when that cannot be told; see {@link stoppedBefore}.
   */
  readonly stopped?: readonly ExecutionTest[];
  /** Cases whose run of the region is not known, none of them named; see `overwritten.ts`. */
  readonly overwritten?: readonly ExecutionTest[];
  /** The change touches a function a comment leaves out of the recording, so a case that ran the changed code is not recorded. */
  readonly leftOut?: true;
  /** The address the case index carries the region by, one region's in every record of its module (`regionAddresses`): a reader joins one region across several records by it. */
  readonly address?: string;
}

/**
 * What one changed file's rows say. `recorded` tells a file the run never
 * loaded from one whose regions nobody entered: both read as an empty list, and
 * they are opposite facts. A changed test file has no module row, so `cases`
 * names the cases it declares, the honest answer to what the change touched.
 */
export interface CoveringChange {
  readonly file: string;
  /** The commit the record was made at, when that commit held no file by this name: the missing row is then no statement about the run. */
  readonly absentAt?: string;
  /** Whether the index holds a module row for this file at all. */
  readonly recorded: boolean;
  readonly regions: readonly CoveringRegion[];
  /** Named cases this file declares, when it is a test file the index knows. */
  readonly cases: readonly ExecutionTest[];
}

/** What {@link coveringChange} needs beside the index and the changed lines to tell a hole from code no probe could see. */
export interface CoveringChangeOptions {
  /**
   * The file graph, carrying the taints' shadows (`relationsOfFiles(records, { shadows })`).
   *
   * A case whose file mocked the changed module, or reaches it only through a
   * mock, is neither a test nor a passenger there: it ran against the mock, and
   * nothing in the real module's text reaches it. Without the graph every
   * crossing stands, which is the record as written.
   */
  readonly relations?: Relations;
  /** Each file's functions a comment leaves out of the recording, by their lines ({@link LeftOutLines.functions}). */
  readonly leftOut?: ReadonlyMap<string, LeftOutLines['functions']>;
}

/**
 * Join a diff to the cases that went where it changed.
 *
 * The caller supplies the changed lines rather than a diff, because
 * {@link changedLines} is already the one parse of it that the file-grain
 * selector uses — two parses of one diff disagree at the edges a review is
 * least able to check, and a renamed or binary path is exactly such an edge.
 *
 * Files come back in the order the diff named them and every changed file comes
 * back, silent ones included. A reader that filtered the silent ones out would
 * print a confident report about the half of the change it happened to have
 * measured.
 */
export function coveringChange(
  index: ExecutionIndex,
  changed: ReadonlyMap<string, readonly { readonly start: number; readonly end: number }[]>,
  options: CoveringChangeOptions = {},
): readonly CoveringChange[] {
  const modules = new Map(index.modules.map((module) => [module.file, module]));
  const declared = new Map<string, ExecutionTest[]>();
  for (const test of index.tests) {
    const already = declared.get(test.file);
    if (already === undefined) declared.set(test.file, [test]);
    else already.push(test);
  }

  const answers: CoveringChange[] = [];
  for (const [file, ranges] of changed) {
    const module = modules.get(file);
    const cases = declared.get(file) ?? [];
    if (module === undefined) {
      answers.push({ file, recorded: false, regions: [], cases });
      continue;
    }

    const stopped = stoppedIn(index, module, options.relations);
    // `ownedBlocks` keeps every block in its place, so the module's addresses are read by position.
    const addresses = regionAddresses(module.blocks).map(([address]) => address);
    const lines = merged(ranges);
    const changes = (startLine: number, endLine: number): boolean => {
      const met = lines[firstAt(lines.length, (at) => lines[at]!.end >= startLine)];
      return met !== undefined && met.start <= endLine;
    };
    const leftOut = (options.leftOut?.get(file) ?? []).filter(([first, last]) => changes(first, last));
    const touchesLeftOut = (block: Pick<CoveringRegion, 'startLine' | 'endLine'>): boolean => leftOut.some(([first, last]) =>
      (block.startLine <= first && last <= block.endLine) || (first <= block.startLine && block.endLine <= last));
    let loaders: readonly CoveringTest[] | undefined;
    const regions = ownedBlocks(index, module, options.relations)
      .map((block, at) => ({ block, address: addresses[at] }))
      .filter(({ block }) =>
        block.source && changes(block.startLine, block.endLine),
      )
      .map(({ block, address }): CoveringRegion => {
        const record = blockRecord(index, stopped, block);
        const tests = record.tests.filter((test) => test.loaded !== true);
        const carried = record.tests.filter((test) => test.loaded === true);
        const region = { kind: block.kind, name: block.name, startLine: block.startLine, endLine: block.endLine, ...record, tests, ...(address === undefined ? {} : { address }), ...(touchesLeftOut(block) ? { leftOut: true as const } : {}) };
        if (block.loaded !== true) return { ...region, passengers: carried };
        loaders ??= loadersOf(index, file, options.relations);
        if (loaders === undefined) return region;
        const known = new Set([...tests, ...carried].map((test) => test.id));
        return { ...region, passengers: [...carried, ...loaders.filter((test) => !known.has(test.id))] };
      });

    answers.push({ file, recorded: true, regions, cases });
  }
  return answers;
}

/**
 * The lines of each changed range no recorded region holds, one list to a range: a range a region only partly holds
 * keeps the rest. The record cannot say whether any case runs them. A region without an origin, at `NO_LINE`, holds
 * no line, and one whose end is above its start holds its first line.
 */
export function unheldLines(regions: readonly Pick<CoveringRegion, 'startLine' | 'endLine'>[], ranges: readonly LineRange[]): readonly (readonly LineRange[])[] {
  const held = merged(regions.flatMap(({ startLine, endLine }) => (startLine === NO_LINE ? [] : [{ start: startLine, end: Math.max(startLine, endLine) }])));
  return ranges.map((range) => outside(range, held));
}
