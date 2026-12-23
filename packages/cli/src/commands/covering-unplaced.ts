// compass: variance-authority.reach
/**
 * The held lines a recorded region was edited on and that the held text gives
 * to no region: which of them are its own now is not known, so whether a case
 * ran them is not either. A whole file and one function of it are read alike.
 */

import type { ExecutionBlock, ExecutionModule } from '@variance-authority/sense/execution';
import type { HeldLines, Placement, placeRegions } from '@variance-authority/sense/change';

/**
 * The held lines that stand where a region with no known lines, or none left,
 * did, or that a placed one was recorded with and no longer holds, and that no
 * placed region but the ones the record has around it holds, ascending. `asked` narrows the
 * regions read; every one is when absent.
 */
export function unplacedIn(
  module: ExecutionModule,
  regions: ReturnType<typeof placeRegions>,
  placement: Placement,
  asked: (block: ExecutionBlock) => boolean = () => true,
): readonly number[] {
  const lines = module.blocks.flatMap((block) => {
    if (!block.source || block.kind === 'module' || !asked(block)) return [];
    const now = regions.get(block)?.lines;
    const span = placement.place(block)?.lines;
    if (span === undefined || (now !== undefined && within(span, now))) return [];
    const held = new Set([...regions].flatMap(([other, { lines: own }]) =>
      own === undefined || !other.source || within(block, other) ? [] : linesIn({
        startLine: Math.max(own.startLine, span.startLine), endLine: Math.min(own.endLine, span.endLine),
      })));
    if (now !== undefined) for (const line of linesIn(span)) if (within({ startLine: line, endLine: line }, now) || placement.recordedLine(line) === undefined) held.add(line);
    return linesIn(span).filter((line) => !held.has(line));
  });
  return [...new Set(lines)].sort((left, right) => left - right);
}

/** Why the run of a line {@link unplacedIn} names is not known. */
export function whyUnplaced(file: string): string {
  return `the record does not say which code of ${file} as it is now is the recorded one`;
}

/** Whether `inner` stands inside `outer`, or on the same lines. */
export function within(inner: HeldLines, outer: HeldLines): boolean {
  return outer.startLine <= inner.startLine && inner.endLine <= outer.endLine;
}

/** Each line of a run, ascending. */
export function linesIn({ startLine, endLine }: HeldLines): number[] {
  return Array.from({ length: Math.max(endLine - startLine + 1, 0) }, (_, at) => startLine + at);
}
