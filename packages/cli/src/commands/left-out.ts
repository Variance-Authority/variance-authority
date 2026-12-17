// compass: variance-authority.reach
/**
 * What an author's `variance-disable` comment leaves out of the recording, as
 * `covering` and `grow` say it: the lines, and each comment that was not
 * followed with why, since such a file is probed whole.
 */

import { leftOutOf, textsAt, type LeftOutLines, type Placement } from '@variance-authority/sense/test-selection';
import type { AskedLines } from './covering-lines.js';
import { runsText } from './covering-at.js';
import type { StatedChange, StatedRegion } from './covering.js';

/** What comments leave out of the asked lines, in the held text's numbers. */
export interface LeftOutAsked extends LeftOutLines {
  /** Segments the held text leaves out and the recording did not: the comments were written since. */
  readonly next?: LeftOutLines['lines'];
}

/**
 * What the recording left out of the asked lines, or of the file when no line was asked, as the comments of the text
 * the run went over say it: the held text may have gained or lost them since. `placement` carries those lines into
 * the held text; with no snapshot to place against, the held text is read for both. Undefined when there is nothing.
 */
export function leftOutOfAsked(text: string, file: string, asked: AskedLines | undefined, placement: Placement | undefined): LeftOutAsked | undefined {
  const held = leftOutOf(text, file);
  const recorded = placement === undefined || placement.recorded === text ? held : placement.recorded === undefined ? undefined : leftOutOf(placement.recorded, file);
  const among = (lines: LeftOutLines['lines'], named: readonly number[] | undefined) =>
    named === undefined ? lines : lines.filter(([start, end]) => named.some((line) => start <= line && line <= end));
  const placed = asked?.placed.map((line) => line.held);
  const left = (recorded?.lines ?? []).flatMap(([startLine, endLine]): LeftOutLines['lines'] => {
    const now = placement === undefined ? { startLine, endLine } : placement.place({ startLine, endLine })?.lines;
    return now === undefined ? [] : [[now.startLine, now.endLine]];
  });
  const lines = among(left, placed);
  const next = recorded === held ? [] : among(held?.lines ?? [], placed === undefined ? undefined : [...placed, ...asked!.unplaced])
    .filter(([start, end]) => !left.some((one) => one[0] <= end && start <= one[1]));
  const refused = held?.refused ?? [];
  if (lines.length + refused.length + next.length === 0) return undefined;
  return { lines, refused, ...(next.length === 0 ? {} : { next }) };
}

/**
 * `changed` with each module's own region no case entered marked where a comment left code of it out of the recording
 * at `at`: the cases that loaded the file may have run it, and the record says nothing of which did.
 */
export function markLeftOut(changed: readonly StatedChange[], root: string, at: string | undefined): readonly StatedChange[] {
  const silent = (region: StatedRegion) => region.kind === 'module' && region.tests.length === 0;
  const asked = changed.filter((file) => file.regions.some(silent)).map((file) => file.file);
  if (at === undefined || asked.length === 0) return changed;
  const texts = textsAt(root, new Map([[at, asked]])).get(at);
  return changed.map((file) => {
    const text = texts?.get(file.file);
    const lines = text === undefined ? [] : leftOutOf(text, file.file)?.lines ?? [];
    if (lines.length === 0) return file;
    const held = (region: StatedRegion) => silent(region) && lines.some(([start, end]) => start <= region.endLine && region.startLine <= end);
    return { ...file, regions: file.regions.map((region) => (held(region) ? { ...region, leftOut: true as const } : region)) };
  });
}

/** The sentences: what is left out and what stands for it, what the next run leaves out, then each comment not followed. */
export function leftOutText(file: string, left: LeftOutAsked): readonly string[] {
  const named = (lines: LeftOutLines['lines']): { readonly said: string; readonly one: boolean } => {
    const one = lines.length === 1 && lines[0]![0] === lines[0]![1];
    return { said: `${one ? 'Line' : 'Lines'} ${runsText(lines.map(([startLine, endLine]) => ({ startLine, endLine })))} of ${file}`, one };
  };
  const out = named(left.lines);
  const next = named(left.next ?? []);
  return [
    ...(left.lines.length === 0 ? [] : [
      `${out.said} ${out.one ? 'was' : 'were'} left out of the recording by a comment: it holds nothing from inside, so a case covers ${out.one ? 'it' : 'them'} by entering the code around.`,
    ]),
    ...(left.next === undefined ? [] : [
      `${next.said} ${next.one ? 'is' : 'are'} left out by a comment written since the recording: the next run records nothing inside.`,
    ]),
    ...left.refused.map(({ line, why }) => `The comment at line ${line} of ${file} leaves nothing out, so a run records the whole file: ${why}.`),
  ];
}
