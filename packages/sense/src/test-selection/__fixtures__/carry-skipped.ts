// compass: variance-authority.reach.crossings
/** A record carried through a run whose every test was skipped. */

import { freshCases } from '../case-fold.js';
import { landRun } from '../landing.js';
import { CrossingSets } from '../crossing-sets.js';
import { encodeSetExecutionIndex } from '../execution-set-format.js';
import { digestString } from '../../digest.js';
import { INSTRUMENTATION_ID } from '../../instrument/index.js';
import { caseOf, commit, held, runElsewhere, runTests, touching, walking, type Walk } from './carry-contract.js';
import { A, B, check, effects, type Ask } from './carry-stories.js';

/**
 * A full recording, a comment, a run whose only file had every test skipped,
 * and a run of other tests. The skipped run is the last one and names no case;
 * it entered nothing, so what the file's cases entered before stays, and an
 * edit in each effect is selected by the test that ran it.
 */
export async function everyTestSkippedThenRunElsewhere(ask: Ask, scope: (walk: Walk) => Promise<readonly string[]>): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    check(walk, 'the last run before', await scope(walk), [caseOf(A), caseOf(B)]);
    const recorded = await held(walk);
    await commit(walk, effects({ note: true }), 'a comment');

    const tests = [{ file: A, complete: false, preconditions: [{ name: A, digest: digestString('') }] }];
    const none = { bytes: encodeSetExecutionIndex({ tests: [], modules: [], sets: new CrossingSets(0).pool() }), passes: 0, crossings: 0, cases: 0 };
    await landRun(
      walk.coverageFile,
      { version: 3, instrumentation: INSTRUMENTATION_ID, commit: walk.head, tests, modules: [] },
      walk.root,
      walk.cacheRoot,
      await freshCases(Promise.resolve(none), { tests, commit: walk.head }, true),
    );
    check(walk, 'the skipped run is the last, with no case', await scope(walk), []);
    check(walk, 'the skipped file keeps its cases', await held(walk), recorded);

    await runElsewhere(walk);
    check(walk, 'an edit in the first effect', await ask(walk, touching(walk.text, 'first')), [A]);
    check(walk, 'an edit in the second effect', await ask(walk, touching(walk.text, 'second')), [B]);
  });
}
