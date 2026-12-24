/**
 * The history of a region an edit only wrote a line against: the region is the
 * one the record holds, so a comparison pairs the two, and says of it what a
 * run measured and nothing more.
 */

import { keepRecord, type Compare } from './carry-comparison.js';
import { commit, owed, runElsewhere, runTests, walking } from './carry-contract.js';
import { A, B, check } from './carry-stories.js';

/** A function that returns early; `more` is a line written against the last of the rest of its body. */
const early = (options: { readonly more?: boolean } = {}): string => [
  "hit('top');",
  'export function f(x: number) {',
  '  if (x === 1) {',
  "    return hit('one');",
  '  }',
  "  hit('rest');",
  ...(options.more === true ? ["  hit('more');"] : []),
  '}',
  '',
].join('\n');

/**
 * A full recording, a line written against the last of the rest of the body,
 * and a run of other tests that carries the record over it, then a run of the
 * two tests.
 *
 * No line of the rest changed, and it closes on no line of its own, so the
 * line written is in it, and in the function around it. Both tests entered the
 * function and B the rest, before the edit: whether they still do was not
 * measured, and a comparison says so of both regions. Once both ran, nothing
 * moved.
 */
export async function lineWrittenAgainstThenRunElsewhere(compare: Compare): Promise<void> {
  await walking(early(), { [A]: ['top', 'one'], [B]: ['top', 'rest', 'more'] }, async (walk) => {
    await runTests(walk, [A, B]);
    const base = await keepRecord(walk, 'before the line');
    await commit(walk, early({ more: true }), 'a line against the last');
    await runElsewhere(walk);

    check(walk, 'owed after the line', await owed(walk), [A, B]);
    check(walk, 'the comparison', await compare(walk, base), { lost: 0, unmeasured: 2, left: {} });

    await runTests(walk, [A, B]);
    check(walk, 'the comparison once both ran', await compare(walk, base), { lost: 0, unmeasured: 0, left: {} });
  });
}
