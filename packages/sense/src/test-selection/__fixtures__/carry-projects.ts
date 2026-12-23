// compass: variance-authority.reach.crossings
/**
 * A record two projects of a runner fed, carried through runs of one of them.
 */

import { caseOf, commit, held, owed, runElsewhere, runTests, touching, walking } from './carry-contract.js';
import { A, B, check, effects, type Ask } from './carry-stories.js';

/**
 * A file two projects run, each with a setup file of its own, recorded whole;
 * then a comment, a run of one project and a run of other tests. The project
 * left out keeps the region only it entered, so an edit there selects the
 * file, and the file is owed a run until one run has both.
 */
export async function oneProjectThenRunElsewhere(ask: Ask): Promise<void> {
  const [desktop, mobile] = [`|desktop| ${caseOf(A)}`, `|mobile| ${caseOf(A)}`];
  await walking(effects(), { [desktop]: ['top', 'outer', 'first'], [mobile]: ['top', 'outer', 'second'], [B]: ['top'] }, async (walk) => {
    await runTests(walk, [desktop, mobile, B]);
    const recorded = { top: [A, B], outer: [A], first: [A], second: [A] };
    check(walk, 'recorded', (await held(walk)).rows, recorded);

    await commit(walk, effects({ note: true }), 'a comment');
    await runTests(walk, [mobile], { leftOut: new Map([[A, ['desktop']]]) });
    await runElsewhere(walk);
    check(walk, 'the project left out keeps what it entered', (await held(walk)).rows, recorded);
    check(walk, 'one project ran, so the file is owed a run', await owed(walk), [A]);
    check(walk, 'an edit only the project left out entered', await ask(walk, touching(walk.text, 'first')), [A]);

    await runTests(walk, [desktop, mobile]);
    check(walk, 'both projects ran', await owed(walk), []);
  });
}
