/**
 * `variance story --amplifiers`: the callers that multiply work, read across
 * every case the flags name. A row is one caller and one function it calls,
 * ranked by the visits made beyond one call each time the caller runs, marked
 * rows first. It carries two marks: quadratic where, across three sizes or more
 * of one test, each size makes more calls each time the caller runs and more
 * visits each call; growing where, within one run of the caller, each call along
 * it makes more visits the later it comes. A row with no
 * caller, whose calls and visits grow as quadratic reads them, is driven by the
 * runner instead (`Amplifier.driven`). A row whose
 * calls and visits rise together only across different tests is unproven, a
 * state and not a mark: it names the tests to run at three sizes or more.
 */

import { lines, type Amplified, type Amplifier, type Amplifiers } from '@variance-authority/sense/story';
import { CALL_LIMIT, rowsJson, some, widthOf } from './story-rows.js';

/** A ratio as a row prints it: whole where it is whole, else to one decimal. */
const amount = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

const span = ([least, most]: readonly [number, number]) => (amount(least) === amount(most) ? amount(least) : `${amount(least)}-${amount(most)}`);

/** A count and its noun, singular where the count is one: padded to the plural's width in a row, as `story --growth` pads its own. */
const counted = (text: string, one: string, pad = false) => `${text} ${text.trim() === '1' ? `${one}${pad ? ' ' : ''}` : `${one}s`}`;

const where = (one: Amplified) => `${one.file}${one.startLine === undefined ? '' : `:${lines(one.startLine, one.endLine)}`} ${one.name}`;

export function amplifiersText({ found, edges, stories, partial, storiesWithOmittedRuns = 0, unresolved, unreadable }: Amplifiers): string[] {
  const text = [`amplifiers  read from ${some(stories, 'story', 'stories')}`];
  if (edges === 0) text.push('  no caller called a function more than once in one run');
  else {
    const quadratic = found.filter((row) => row.quadratic).length;
    const driven = found.filter((row) => row.driven).length;
    const growing = found.filter((row) => row.growing > 0).length;
    const unproven = found.filter((row) => row.scale.length > 0).length;
    text.push(
      `  ${some(edges, 'caller called a function', 'callers called a function')} more than once in one run, marked rows first, then the most visits beyond one call;`,
      `  quadratic, ${quadratic} of those shown: across three sizes or more of one test, each size makes more calls each time the caller runs and more visits each call`,
      ...(driven === 0
        ? []
        : [
            `  driven by the runner, ${driven} of those shown: across three sizes or more of one test, each size makes more calls and more visits each call, and no instrumented function was seen making the calls: the test's own loop did, a library, or the function the row says they may have come through; the work is quadratic if the application makes as many calls on one input`,
          ]),
      `  growing, ${growing} of those shown: within one run of the caller, over eight calls or more, each call makes more visits the later it comes`,
      ...(unproven === 0
        ? []
        : [
            `  unproven, ${unproven} of those shown: calls each run and visits each call rise together across different tests, and no one test runs it at three sizes; run a test named to scale at three sizes or more, record it alone and read again`,
          ]),
      `  ${CALL_LIMIT}`,
      ...rowsText(found),
    );
  }
  if (edges > found.length) text.push(`  and ${edges - found.length} more, ranked lower`);
  if (unresolved > 0) text.push(`  ${some(unresolved, 'file')} ran in one story or more at a text the recording holds no functions for, so the calls made there are not read, and a story that ran one marks nothing`);
  if (partial > 0) {
    text.push(`  ${some(partial, 'story', 'stories')} lost some of what ${partial === 1 ? 'its' : 'their'} test ran, or another test ran in the middle of ${partial === 1 ? 'it, so it marks' : 'them, so they mark'} nothing`);
  }
  if (storiesWithOmittedRuns > 0) {
    text.push(`  caller runs with missing returns were omitted in ${some(storiesWithOmittedRuns, 'story', 'stories')}`);
  }
  if (unreadable > 0) text.push(`  ${some(unreadable, 'story file')} could not be read as ${unreadable === 1 ? 'a story' : 'stories'} this build writes`);
  return text;
}

function rowsText(rows: readonly Amplifier[]): string[] {
  const cells = rows.map((row) => ({
    row,
    beyond: amount(row.beyond),
    calls: row.callsPerEntry === undefined ? '' : span(row.callsPerEntry),
    visits: row.visitsPerCall === undefined ? '' : span(row.visitsPerCall),
  }));
  const beyond = widthOf(cells, (cell) => cell.beyond);
  const calls = widthOf(cells, (cell) => cell.calls);
  const visits = widthOf(cells, (cell) => cell.visits);
  const figures = (callsEach: string, visitsEach: string): string =>
    callsEach === '' || visitsEach === ''
      ? 'per-run figures unavailable'
      : `${counted(callsEach.padStart(calls), 'call', true)} each run  ${counted(visitsEach.padStart(visits), 'visit', true)} each call`;
  return cells.flatMap(({ row, ...cell }) => [
    `  beyond ${cell.beyond.padStart(beyond)}  ${figures(cell.calls, cell.visits)}  in ${some(row.stories, 'story', 'stories')}${row.quadratic ? '  quadratic' : ''}${row.driven ? '  driven by the runner' : ''}${row.growing > 0 ? `  growing in ${some(row.growing, 'story', 'stories')}` : ''}${row.scale.length > 0 ? '  unproven' : ''}`,
    `      ${row.caller === undefined ? 'the runner' : where(row.caller)}${row.through === undefined ? '' : `, through ${where(row.through)} or directly`}`,
    `        calls ${where(row.callee)}`,
    ...row.growingIn.map((one) => `      growing in ${one.file} > ${one.name}${one.project === undefined ? '' : ` (${one.project})`}`),
    ...row.scale.map((one) => `      scale ${one.file}${one.line === undefined ? '' : `:${one.line}`} > ${one.name}${one.project === undefined ? '' : ` (${one.project})`}`),
    ...row.worst.map((worst) => `      ${counted(amount(worst.callsPerEntry), 'call')} each run, ${counted(amount(worst.visitsPerCall), 'visit')} each call in ${worst.file} > ${worst.name}${worst.project === undefined ? '' : ` (${worst.project})`}`),
  ]);
}

/** The same rows for json, with how many edges there are, how many were left out, and how a caller is read. */
export function amplifiersJson({ found, ...counts }: Amplifiers): unknown {
  return rowsJson(counts, found, CALL_LIMIT, counts.edges);
}
