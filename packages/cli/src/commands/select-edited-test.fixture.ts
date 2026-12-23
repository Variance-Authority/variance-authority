import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { BEFORE, git, published, totalModule } from './mainline-fixture.js';

export const EDIT = '// the edit\n';

/** The suite's record holds the edited test's own precondition only when `ranEdit` is set. */
export async function recordedCheckout(home: string, complete: boolean, { ranEdit = false, holdsOther = true } = {}) {
  return published(home, {
    publish: false,
    record: async (dir) => {
      await writeTestCoverage(testCoverageFile(dir, { suite: 'unit' }), {
        version: 3,
        instrumentation: 'fixture',
        commit: await git(dir, 'rev-parse', 'HEAD'),
        tests: [
          ...(holdsOther ? [{ file: 'test/other.test.ts', complete: true, startedPrograms: [], preconditions: [], duration: 1_000 }] : []),
          { file: 'test/total.test.ts', complete, startedPrograms: [], duration: 1_000, preconditions: ranEdit ? [{ name: 'test/total.test.ts', digest: digestString(`${await readFile(join(dir, 'test/total.test.ts'), 'utf8')}${EDIT}`) }] : [] },
        ],
        modules: [{ file: 'src/total.ts', sourceDigest: digestString(BEFORE), instrumented: true, blocks: [totalModule(['test/total.test.ts'])] }],
      });
    },
  });
}
