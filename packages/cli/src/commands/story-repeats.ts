/**
 * `variance story --repeats`: the loops, and the callbacks a call ran again,
 * whose every round made some of the same visits. It ranks them by the visits
 * made again and judges none: a loop asked to do one thing for each of ten
 * suites is listed beside one that read a whole record ten times.
 */

import { lines, type RepeatedRounds, type Route } from '@variance-authority/sense/story';
import { rowsJson, shownOf, widthOf } from './story-rows.js';

/** What a row can hold that is not the loop's own, said in the answer: the tape has no exits, so a round is read to the next opening. */
export const ROUND_LIMIT = "a round runs until the next begins, so it can hold work of a generator's or a stored callback's caller, or of another call of the same function";

export function repeatsText(route: Route, repeats: readonly RepeatedRounds[]): string[] {
  if (repeats.length === 0) {
    const partial = route.untaped > 0 || route.unresolved.length > 0 ? ' in what the story holds' : '';
    return [`  no loop, and no function written in a call, made the same visits again in every round${partial}`];
  }
  const { shown, rest } = shownOf(repeats);
  const cells = shown.map((row) => {
    const of = row.fewest === row.most ? `${row.most}` : `${row.fewest}-${row.most}`;
    const span = row.startLine === undefined ? '' : `:${lines(row.startLine, row.endLine)}`;
    return { again: String(row.again), rounds: String(row.rounds), same: String(row.same), of, where: `${row.file}${span}`, what: nameOf(row) };
  });
  const again = widthOf(cells, (cell) => cell.again);
  const rounds = widthOf(cells, (cell) => cell.rounds);
  const same = widthOf(cells, (cell) => cell.same);
  const of = widthOf(cells, (cell) => cell.of);
  const where = widthOf(cells, (cell) => cell.where);
  return [
    `  ${repeats.length === 1 ? '1 loop or callback' : `${repeats.length} loops and callbacks`} made some of the same visits in every round, the most made again first;`,
    '  the same visits are not the same input, so read one before you change it',
    `  ${ROUND_LIMIT}`,
    ...cells.map((cell) =>
      `  again ${cell.again.padStart(again)}  ${cell.rounds.padStart(rounds)} rounds, ${cell.same.padStart(same)} visits the same in each, of ${cell.of.padEnd(of)}`
      + `  ${cell.where.padEnd(where)}  ${cell.what}`),
    ...(rest > 0 ? [`  and ${rest} more, each made again no more often`] : []),
  ];
}

/** The same rows for json, with how many loops there are and how many were left out. */
export function repeatsJson(repeats: readonly RepeatedRounds[]): unknown {
  return rowsJson({ loops: repeats.length }, repeats, ROUND_LIMIT);
}

/** A loop by its function and its keyword, a callback by its own name. */
function nameOf({ at, name }: RepeatedRounds): string {
  const loop = /(for|while)#\d+\/body$/.exec(at)?.[1];
  return loop === undefined ? name : `${name}, ${loop}`;
}
