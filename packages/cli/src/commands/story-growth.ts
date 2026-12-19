/**
 * `variance story --growth`: the functions whose work outgrew the list they
 * were handed, read across every case the flags name. It ranks them by the
 * visits beyond the list and judges none: the longer list may have differed
 * from the shorter one in more than its length.
 */

import { lines, type CallAtLength, type Growth } from '@variance-authority/sense/story';

type Sized = NonNullable<Growth['sized']>;
type SizedRegion = Sized['grown'][number];
type HiddenRegion = Sized['hidden'][number];
import { CALL_LIMIT, rowsJson, shownOf, some, widthOf } from './story-rows.js';

/** What a row can hold that is not the call's own: the call is read as `--amplifiers` reads it, on the walk's stack. */
export const GROWTH_LIMIT = `${CALL_LIMIT}; a call a function makes of itself counts in the outer call, and of the lists a call is handed, only the longest array is read`;

export function growthText({ stories, partial, unresolved, older, clipped, handed, compared, grown, sized }: Growth): string[] {
  const text = [`growth  read from ${some(stories, 'story', 'stories')}`];
  const { shown, rest } = shownOf(grown);
  const functions = `${some(compared, 'function')} handed lists of different lengths`;
  if (handed === 0) text.push('  no function that could be read was handed a list with anything in it');
  else if (compared > 0 && grown.length === 0) {
    text.push(`  none of ${functions} visited any code more times than the longer list explains`, `  ${GROWTH_LIMIT}`);
  } else if (grown.length > 0) {
    text.push(
      `  ${grown.length} of ${functions} visited some code more times than the longer list explains, the furthest beyond it first;`,
      '  a longer list is not the only thing that differs between two calls, so read one before you change it',
      `  ${GROWTH_LIMIT}`,
      ...rowsText(shown),
    );
  }
  if (rest > 0) text.push(`  and ${rest} more, none further beyond its list`);
  const single = handed - compared;
  if (single > 0) {
    const were = `${single === 1 ? 'function was' : 'functions were'} handed lists of one length only, empty ones aside, so there was nothing to compare`;
    text.push(`  ${single} ${compared === 0 ? '' : 'more '}${were}`);
  }
  if (sized !== undefined) text.push(...sizedText(sized));
  if (older > 0) text.push(`  ${some(older, 'file was', 'files were')} changed between stories: calls at the older text are left out, so record those tests again to compare them`);
  if (unresolved > 0) text.push(`  ${some(unresolved, 'file')} ran in one story or more at a text the recording holds no functions for, so the calls made there are not read`);
  if (clipped > 0) {
    const [their, are] = clipped === 1 ? ['its', 'it is'] : ['their', 'they are'];
    text.push(`  ${some(clipped, 'call was', 'calls were')} handed more than a note holds, so ${their} longest list is not known and ${are} not read`);
  }
  if (partial > 0) {
    text.push(`  ${some(partial, 'story', 'stories')} lost some of what ${partial === 1 ? 'its' : 'their'} test ran or said, so a call or a list can be missing from ${partial === 1 ? 'it' : 'them'}`);
  }
  return text;
}

const UNSIZED = { few: 'ran fewer than three stories', unshared: 'shared no growth between more regions than another', narrow: 'grew less than four times', unplaced: 'could not place the same files in every story' } as const;

/** The families sized by their tapes, the regions that outgrew them, and the families that had no size. */
function sizedText({ sized, unsized, grown, hidden }: Sized): string[] {
  const text: string[] = [];
  const families = `of ${some(sized, 'test family', 'test families')} sized by the loops that walk their input`;
  if (sized > 0 && grown.length === 0) text.push(`  ${families}, no region rose at 1.5 powers of the size or faster`);
  else if (grown.length > 0) {
    const { shown, rest } = shownOf(grown);
    const where = (row: SizedRegion) => `${row.file}${row.startLine === undefined ? '' : `:${row.startLine}`}`;
    const width = widthOf(shown, where);
    const count = (visits: number) => visits.toLocaleString('en-US');
    text.push(
      `  ${families}, ${some(grown.length, 'region')} rose at 1.5 powers of the size or faster, the steepest first;`,
      '  a size read from the tape is the input up to a constant, so read the region before you change it',
      ...shown.flatMap((row) => [
        `  slope ${row.slope.toFixed(2)}  ${where(row).padEnd(width)}  ${row.name}  ${row.path}`,
        `      ${row.runs.map((run, at) => `${count(run.visits)}${at === 0 ? ' visits at size' : ' at'} ${Number(run.size.toFixed(2))} in ${run.test}`).join(', ')}`,
      ]),
    );
    if (rest > 0) text.push(`  and ${rest} more, none steeper`);
  }
  if (hidden.length > 0) text.push(...hiddenText(hidden));
  const reasons = (Object.keys(UNSIZED) as (keyof typeof UNSIZED)[]).filter((why) => unsized[why] > 0);
  const none = reasons.reduce((sum, why) => sum + unsized[why], 0);
  if (none > 0) text.push(`  ${some(none, 'family', 'families')} of tests had no size: ${reasons.map((why) => `${unsized[why]} ${UNSIZED[why]}`).join(', ')}`);
  return text;
}

/** The rounds whose time grew where their visits did not. */
function hiddenText(hidden: readonly HiddenRegion[]): string[] {
  const { shown, rest } = shownOf(hidden);
  const where = (row: HiddenRegion) => `${row.file}${row.startLine === undefined ? '' : `:${row.startLine}`}`;
  const width = widthOf(shown, where);
  const ms = (time: number) => (time >= 1 ? time.toFixed(1) : time.toPrecision(2));
  return [
    `  ${some(hidden.length, 'round')} took longer the more rounds ran while ${hidden.length === 1 ? 'its' : 'their'} visits stayed flat, the steepest first;`,
    "  the cost is where no probe is, a builtin or code the recording left out, between one round's start and the next",
    ...shown.flatMap((row) => [
      `  slope ${row.slope.toFixed(2)}  ${where(row).padEnd(width)}  ${row.name}  ${row.path}`,
      `      ${row.runs.map((run) => `${ms(run.ms)} ms a round at ${run.rounds.toLocaleString('en-US')} rounds in ${run.test}`).join(', ')}`,
    ]),
    ...(rest > 0 ? [`  and ${rest} more, none steeper`] : []),
  ];
}

function rowsText(shown: Growth['grown']): string[] {
  const cells = shown.map((row) => ({
    row,
    beyond: String(row.beyond),
    more: [String(row.more.length), String(row.more.visits)] as const,
    less: [String(row.less.length), String(row.less.visits)] as const,
    where: `${row.file}${row.startLine === undefined ? '' : `:${lines(row.startLine, row.endLine)}`}`,
  }));
  const beyond = widthOf(cells, (cell) => cell.beyond);
  const where = widthOf(cells, (cell) => cell.where);
  const length = Math.max(widthOf(cells, (cell) => cell.more[0]), widthOf(cells, (cell) => cell.less[0]));
  const [most, least] = [widthOf(cells, (cell) => cell.more[1]), widthOf(cells, (cell) => cell.less[1])];
  const call = ([items, visits]: readonly [string, string], width: number) => `${items.padStart(length)} ${items === '1' ? 'item ' : 'items'} ${visits.padStart(width)} ${visits === '1' ? 'visit ' : 'visits'}`;
  return cells.flatMap((cell) => [
    `  beyond ${cell.beyond.padStart(beyond)}  ${call(cell.more, most)}, ${call(cell.less, least)}  ${cell.where.padEnd(where)}  ${cell.row.name}`,
    ...[cell.row.more, cell.row.less].map((each) => `      ${fromText(each)}`),
  ]);
}

const fromText = ({ list, length, file, test }: CallAtLength) => `\`${list}\` of ${some(length, 'item')} in ${file} > ${test}`;

/** The same rows for json, with how many functions there are and how many were left out. */
export function growthJson({ grown, ...counts }: Growth): unknown {
  return rowsJson({ ...counts, grown: grown.length }, grown, GROWTH_LIMIT);
}
