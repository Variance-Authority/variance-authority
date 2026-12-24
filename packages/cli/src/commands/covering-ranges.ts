// compass: variance-authority.reach
/**
 * The ranges a `covering` answer about a whole file lists. Each recorded region
 * is placed in the held text first, by the rule `covering --function`
 * places it with (`placeRegions`), and the ranges are folded from the placed regions, so two forms of one question never name different lines for
 * one region.
 */

import { stateOf, coveringTestsInFile, type CoveringOptions, type ExecutionIndex, type SourceTestRange } from '@variance-authority/sense/execution';
import type { Placement } from '@variance-authority/sense/change';
import { linesIn, runsOfLines } from './covering-at.js';
import type { CoveringRange } from './covering-frame.js';
import { placedRecord } from './covering-placed.js';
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
): PlacedRanges {
  const module = index.modules.find((candidate) => candidate.file === file);
  // `recorded` is already this answer for a file no edit touched: to place it is to fold the case index once more for the same ranges.
  if (module === undefined || placement?.frame !== 'mapped') {
    return { ranges: recorded.map(stated) };
  }

  const { regions, unsure, why, within, reading } = placedRecord(module, placement);
  const folded = coveringTestsInFile(within(index), file, reading(options));

  const edited = new Set(placement.unplacedLines?.());
  const hidden = new Set(unsure());
  // A line the edit wrote is said to be written, or run over another text, beside the ranges.
  const unknown = [...hidden].filter((line) => !edited.has(line));
  // One written in no region but the module's is none the module is known to have run.
  const own = new Set(module.blocks.flatMap((block) => {
    const lines = block.source && block.kind !== 'module' ? regions.get(block)?.lines : undefined;
    return lines === undefined ? [] : linesIn(lines);
  }));
  for (const line of edited) if (!own.has(line)) hidden.add(line);
  // Whether an edit touched a recorded range is the line map's to say; the lines it adds beside kept ones are written, so already here.
  for (const range of recorded) {
    const where = placement.place(range);
    if (where?.moved === true) for (const line of linesIn(where.lines)) edited.add(line);
  }
  const ranges = folded.flatMap((range) => runsOfLines(linesIn(range).filter((line) => !hidden.has(line))).map((lines): CoveringRange => {
    const held = linesIn(lines);
    return {
      ...stated({ ...range, ...lines }),
      ...(held.some((line) => edited.has(line)) ? { moved: true as const } : {}),
    };
  }));
  return unknown.length === 0 ? { ranges } : {
    ranges,
    unknown: {
      lines: runsOfLines(unknown),
      why: why!,
    },
  };
}

function stated(range: SourceTestRange): CoveringRange {
  const state = stateOf(range);
  return state === undefined ? range : { ...range, state };
}
