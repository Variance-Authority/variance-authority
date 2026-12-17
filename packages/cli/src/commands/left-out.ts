// compass: variance-authority.reach
/**
 * What an author's `variance-disable` comment leaves out of the recording, as
 * `covering` and `grow` say it: the lines, and each comment that was not
 * followed with why, since such a file is probed whole.
 */

import { leftOutOf, type LeftOutLines } from '@variance-authority/sense/test-selection';
import type { AskedLines } from './covering-lines.js';
import { runsText } from './covering-at.js';

/** What the comments of the held text leave out of the asked lines, or of the file when no line was asked; undefined when nothing. */
export function leftOutOfAsked(text: string, file: string, asked: AskedLines | undefined): LeftOutLines | undefined {
  const left = leftOutOf(text, file);
  if (left === undefined || asked === undefined) return left;
  const named = [...asked.placed.map((line) => line.held), ...asked.unplaced];
  const lines = left.lines.filter(([start, end]) => named.some((line) => start <= line && line <= end));
  return lines.length + left.refused.length === 0 ? undefined : { lines, refused: left.refused };
}

/** The sentences: what is left out and what stands for it, then each comment not followed. */
export function leftOutText(file: string, left: LeftOutLines): readonly string[] {
  const runs = left.lines.map(([startLine, endLine]) => ({ startLine, endLine }));
  const one = runs.length === 1 && runs[0]!.startLine === runs[0]!.endLine;
  return [
    ...(runs.length === 0 ? [] : [
      `${one ? 'Line' : 'Lines'} ${runsText(runs)} of ${file} ${one ? 'is' : 'are'} left out by a comment: a run records nothing inside, so a case covers ${one ? 'it' : 'them'} by entering the code around.`,
    ]),
    ...left.refused.map(({ line, why }) => `The comment at line ${line} of ${file} leaves nothing out, so a run records the whole file: ${why}.`),
  ];
}
