// compass: variance-authority.reach
/**
 * The ranges a `covering` answer about a whole file lists. Each recorded region
 * is placed in the held text first, by the rule `covering --function` and
 * `review` place it with (`placeRegions`), and the ranges are folded from the
 * placed regions, so two forms of one question never name different lines for
 * one region.
 */

import { stateOf, coveringTestsInFile, type CoveringOptions, type ExecutionBlock, type ExecutionIndex, type ExecutionModule, type SourceTestRange } from '@variance-authority/sense/execution';
import { placedModule, placeRegions, type HeldLines, type Placement } from '@variance-authority/sense/change';
import { meetsLeftOut, type LeftOutLines } from '@variance-authority/sense/grow-area';
import { blockKey, runsOfLines } from './covering-at.js';
import type { CoveringRange } from './covering-frame.js';
import type { Covering } from './covering.js';

/** The ranges of a file, and the lines of a region the held text does not place, which are in none of them. */
export interface PlacedRanges {
  readonly ranges: readonly CoveringRange[];
  readonly unknown?: NonNullable<Covering['unknown']>;
}

/**
 * Every range of `file` in the held text, with its state; `recorded` is the same
 * fold at the record's own lines. A line left of a region that is gone, or whose
 * own lines are not known, is in no range: read as the region around it, it
 * would take that region's cases for its own.
 */
export function placedRanges(
  index: ExecutionIndex,
  file: string,
  options: CoveringOptions,
  recorded: readonly SourceTestRange[],
  placement: Placement | undefined,
  leftOut: LeftOutLines['functions'] = [],
): PlacedRanges {
  const unseen = meetsLeftOut(leftOut, recorded);
  const module = index.modules.find((candidate) => candidate.file === file);
  if (module === undefined || placement?.frame !== 'mapped') {
    return { ranges: recorded.map((range, at) => stated(range, unseen[at] === true)) };
  }

  const regions = placeRegions(module, placement);
  const now = placedModule(module, regions);
  const was = new Map(module.blocks.filter((block) => regions.get(block)?.lines !== undefined).map((block, at) => [blockKey(now.blocks[at]!), block]));
  const { loadedIn } = options;
  const folded = coveringTestsInFile({ ...index, modules: index.modules.map((each) => (each === module ? now : each)) }, file, {
    ...options,
    ...(loadedIn === undefined ? {} : { loadedIn: (block: ExecutionBlock) => loadedIn(was.get(blockKey(block))!) }),
  });

  const edited = new Set(placement.unplacedLines?.());
  const hidden = new Set(unplacedIn(module, regions, placement));
  // A line the edit wrote is said to be written, or run over another text, beside the ranges.
  const unknown = [...hidden].filter((line) => !edited.has(line)).sort((left, right) => left - right);
  const silent = new Set<number>();
  for (const [at, range] of recorded.entries()) {
    const where = placement.place(range);
    if (where === undefined) continue;
    if (where.moved) for (const line of linesIn(where.lines)) edited.add(line);
    if (unseen[at] === true) for (const line of linesIn(where.lines)) silent.add(line);
  }
  const ranges = folded.flatMap((range) => runsOfLines(linesIn(range).filter((line) => !hidden.has(line))).map((lines): CoveringRange => {
    const held = linesIn(lines);
    return {
      ...stated({ ...range, ...lines }, held.some((line) => silent.has(line))),
      ...(held.some((line) => edited.has(line)) ? { moved: true as const } : {}),
    };
  }));
  return unknown.length === 0 ? { ranges } : {
    ranges,
    unknown: {
      lines: runsOfLines(unknown),
      why: `the record does not say which code of ${file} as it is now is the recorded one`,
    },
  };
}

/**
 * The held lines that stand where a region with no known lines, or none left,
 * did, and that no placed region but the ones the record has around it holds.
 */
function unplacedIn(module: ExecutionModule, regions: ReturnType<typeof placeRegions>, placement: Placement): readonly number[] {
  return module.blocks.flatMap((block) => {
    if (!block.source || block.kind === 'module' || regions.get(block)?.lines !== undefined) return [];
    const span = placement.place(block)?.lines;
    if (span === undefined) return [];
    const held = new Set([...regions].flatMap(([other, { lines }]) =>
      lines === undefined || !other.source || (other.startLine <= block.startLine && block.endLine <= other.endLine) ? [] : linesIn({
        startLine: Math.max(lines.startLine, span.startLine), endLine: Math.min(lines.endLine, span.endLine),
      })));
    return linesIn(span).filter((line) => !held.has(line));
  });
}

function stated(range: SourceTestRange, leftOut: boolean): CoveringRange {
  const state = stateOf(leftOut ? { ...range, leftOut: true } : range);
  return state === undefined ? range : { ...range, state };
}

function linesIn({ startLine, endLine }: HeldLines): number[] {
  return Array.from({ length: Math.max(endLine - startLine + 1, 0) }, (_, at) => startLine + at);
}
