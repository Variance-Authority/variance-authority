/**
 * `variance story --growth`: the functions whose work outgrew the list they
 * were handed, read across every case the flags name. It ranks them by the
 * visits beyond the list and judges none: the longer list may have differed
 * from the shorter one in more than its length.
 */

import { lines, type CallAtLength, type Growth } from '@variance-authority/sense/story';

/** Rows `--growth` prints at most; the rest are counted, and none of them went further beyond its list than a row printed. */
export const GROWTH_ROWS = 20;

/** What a row can hold that is not the call's own, said in the answer: the tape has no exits, so a call is read to the next one. */
export const CALL_LIMIT =
  'a call runs until its function is entered again, so a callback that fires after the call returned still counts in it, and where a function calls itself or its calls overlap, the call entered last takes the work left of the others; of the lists a call is handed, only the longest array is read';

const some = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function growthText({ stories, partial, unresolved, older, clipped, handed, compared, grown }: Growth): string[] {
  const text = [`growth  read from ${some(stories, 'story', 'stories')}`];
  const shown = grown.slice(0, GROWTH_ROWS);
  const functions = `${some(compared, 'function')} handed lists of different lengths`;
  if (handed === 0) text.push('  no function that could be read was handed a list with anything in it');
  else if (compared > 0 && grown.length === 0) {
    text.push(`  none of ${functions} visited any code more times than the longer list explains`, `  ${CALL_LIMIT}`);
  } else if (grown.length > 0) {
    text.push(
      `  ${grown.length} of ${functions} visited some code more times than the longer list explains, the furthest beyond it first;`,
      '  a longer list is not the only thing that differs between two calls, so read one before you change it',
      `  ${CALL_LIMIT}`,
      ...rowsText(shown),
    );
  }
  if (grown.length > shown.length) text.push(`  and ${grown.length - shown.length} more, none further beyond its list`);
  const single = handed - compared;
  if (single > 0) {
    const were = `${single === 1 ? 'function was' : 'functions were'} handed lists of one length only, empty ones aside, so there was nothing to compare`;
    text.push(`  ${single} ${compared === 0 ? '' : 'more '}${were}`);
  }
  if (older > 0) text.push(`  ${some(older, 'file was', 'files were')} changed between stories: calls at the older text are left out, so record those tests again to compare them`);
  if (unresolved > 0) text.push(`  ${some(unresolved, 'file')} ran at a text the recording holds no functions for, so no call in ${unresolved === 1 ? 'it' : 'them'} is read`);
  if (clipped > 0) {
    const [their, are] = clipped === 1 ? ['its', 'it is'] : ['their', 'they are'];
    text.push(`  ${some(clipped, 'call was', 'calls were')} handed more than a note holds, so ${their} longest list is not known and ${are} not read`);
  }
  if (partial > 0) {
    text.push(`  ${some(partial, 'story', 'stories')} lost some of what ${partial === 1 ? 'its' : 'their'} test ran or said, so a call or a list can be missing from ${partial === 1 ? 'it' : 'them'}`);
  }
  return text;
}

function rowsText(shown: Growth['grown']): string[] {
  const cells = shown.map((row) => ({
    row,
    beyond: String(row.beyond),
    more: [String(row.more.length), String(row.more.visits)] as const,
    less: [String(row.less.length), String(row.less.visits)] as const,
    where: `${row.file}${row.startLine === undefined ? '' : `:${lines(row.startLine, row.endLine)}`}`,
  }));
  const wide = (of: (cell: (typeof cells)[number]) => string) => Math.max(...cells.map((cell) => of(cell).length));
  const beyond = wide((cell) => cell.beyond);
  const where = wide((cell) => cell.where);
  const length = Math.max(wide((cell) => cell.more[0]), wide((cell) => cell.less[0]));
  const [most, least] = [wide((cell) => cell.more[1]), wide((cell) => cell.less[1])];
  const call = ([items, visits]: readonly [string, string], width: number) => `${items.padStart(length)} ${items === '1' ? 'item ' : 'items'} ${visits.padStart(width)} ${visits === '1' ? 'visit ' : 'visits'}`;
  return cells.flatMap((cell) => [
    `  beyond ${cell.beyond.padStart(beyond)}  ${call(cell.more, most)}, ${call(cell.less, least)}  ${cell.where.padEnd(where)}  ${cell.row.name}`,
    ...[cell.row.more, cell.row.less].map((each) => `      ${fromText(each)}`),
  ]);
}

const fromText = ({ list, length, file, test }: CallAtLength) => `\`${list}\` of ${some(length, 'item')} in ${file} > ${test}`;

/** The same rows for json, with how many functions there are and how many were left out. */
export function growthJson({ grown, ...counts }: Growth): unknown {
  const more = grown.length - GROWTH_ROWS;
  return { ...counts, grown: grown.length, found: grown.slice(0, GROWTH_ROWS), ...(more > 0 ? { more } : {}), limit: CALL_LIMIT };
}
