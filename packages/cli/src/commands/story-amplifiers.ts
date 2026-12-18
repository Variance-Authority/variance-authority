/**
 * `variance story --amplifiers`: the callers that multiply work, read across
 * every case the flags name. A row is one caller and one function it calls,
 * ranked by the visits made beyond one call each time the caller runs, marked
 * rows first. It carries two marks: quadratic where, across three whole stories
 * or more, the calls each time the caller runs and the visits each call makes
 * grow together; growing where, within one story, each call along it makes more
 * visits the later it comes.
 */

import { lines, type Amplified, type Amplifier, type Amplifiers } from '@variance-authority/sense/story';
import { some } from './story-growth.js';
import { widthOf } from './story-rows.js';

/** How the caller of a call is read, said in the answer: the tape records no returns. */
export const CALLER_LIMIT =
  'a story records no returns, so a function counts as returned once another function runs and the story never comes back to it; a call made as the last thing its caller does is charged to the caller below it, and a function nothing instrumented called, such as a test in a file the run did not instrument, is called by the runner';

/** A ratio as a row prints it: whole where it is whole, else to one decimal. */
const amount = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

const span = ([least, most]: readonly [number, number]) => (amount(least) === amount(most) ? amount(least) : `${amount(least)}-${amount(most)}`);

/** A count and its noun, singular where the count is one: padded to the plural's width in a row, as `story --growth` pads its own. */
const counted = (text: string, one: string, pad = false) => `${text} ${text.trim() === '1' ? `${one}${pad ? ' ' : ''}` : `${one}s`}`;

const where = (one: Amplified) => `${one.file}${one.startLine === undefined ? '' : `:${lines(one.startLine, one.endLine)}`} ${one.name}`;

export function amplifiersText({ found, edges, stories, partial, unresolved, unreadable }: Amplifiers): string[] {
  const text = [`amplifiers  read from ${some(stories, 'story', 'stories')}`];
  if (edges === 0) text.push('  no caller called a function more than once each time it ran');
  else {
    const quadratic = found.filter((row) => row.quadratic).length;
    const growing = found.filter((row) => row.growing > 0).length;
    text.push(
      `  ${some(edges, 'caller called a function', 'callers called a function')} more than once each time ${edges === 1 ? 'it' : 'they'} ran, marked rows first, then the most visits beyond one call;`,
      `  quadratic, ${quadratic} of those shown: across three whole stories or more, the calls each time the caller runs and the visits each call makes grow together`,
      `  growing, ${growing} of those shown: within one story, over eight calls or more, each call makes more visits the later it comes`,
      `  ${CALLER_LIMIT}`,
      ...rowsText(found),
    );
  }
  if (edges > found.length) text.push(`  and ${edges - found.length} more, none further beyond one call; --limit widens it`);
  if (unresolved > 0) text.push(`  ${some(unresolved, 'file')} ran in one story or more at a text the recording holds no functions for, so the calls made there are not read`);
  if (partial > 0) {
    text.push(`  ${some(partial, 'story', 'stories')} lost some of what ${partial === 1 ? 'its' : 'their'} test ran, so ${partial === 1 ? 'its counts are' : 'their counts are'} short and mark nothing`);
  }
  if (unreadable > 0) text.push(`  ${some(unreadable, 'story file')} could not be read as ${unreadable === 1 ? 'a story' : 'stories'} this build writes`);
  return text;
}

function rowsText(rows: readonly Amplifier[]): string[] {
  const cells = rows.map((row) => ({ row, beyond: amount(row.beyond), calls: span(row.callsPerEntry), visits: span(row.visitsPerCall) }));
  const beyond = widthOf(cells, (cell) => cell.beyond);
  const calls = widthOf(cells, (cell) => cell.calls);
  const visits = widthOf(cells, (cell) => cell.visits);
  return cells.flatMap(({ row, ...cell }) => [
    `  beyond ${cell.beyond.padStart(beyond)}  ${counted(cell.calls.padStart(calls), 'call', true)} each run  ${counted(cell.visits.padStart(visits), 'visit', true)} each call  in ${some(row.stories, 'story', 'stories')}${row.quadratic ? '  quadratic' : ''}${row.growing > 0 ? `  growing in ${some(row.growing, 'story', 'stories')}` : ''}`,
    `      ${row.caller === undefined ? 'the runner' : where(row.caller)}`,
    `        calls ${where(row.callee)}`,
    ...row.growingIn.map((one) => `      growing in ${one.file} > ${one.name}${one.project === undefined ? '' : ` (${one.project})`}`),
    ...row.worst.map((worst) => `      ${counted(amount(worst.callsPerEntry), 'call')} each run, ${counted(amount(worst.visitsPerCall), 'visit')} each call in ${worst.file} > ${worst.name}${worst.project === undefined ? '' : ` (${worst.project})`}`),
  ]);
}

/** The same rows for json, with how many edges there are, how many `--limit` left out, and how a caller is read. */
export function amplifiersJson({ found, ...counts }: Amplifiers): unknown {
  return { ...counts, found, ...(counts.edges > found.length ? { more: counts.edges - found.length } : {}), limit: CALLER_LIMIT };
}
