import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { provesRecorded, repository } from './proves-recorded.fixture.js';

// `variance proves` over a suite recorded through the real Jest seam, and asked with the command that runs it.
const fixture = 'packages/sense/test/fixtures/proves-jest';
const { proves, rowsOf } = provesRecorded(fixture, [
  process.execPath, resolve(repository, 'node_modules/jest/bin/jest.js'), '--config', resolve(repository, fixture, 'jest.config.mjs'), '--watchman=false', '--ci',
]);

describe('variance proves under Jest', () => {
  it('counts a test as failed when Jest fails it after its body ended, by a snapshot, in a hook or by an expected failure that did not come, and as survived when Jest passes it', async () => {
    const answer = rowsOf(await proves('test/greet.case.ts', 'src/greet.ts'));

    expect(answer.filter((row) => row.includes('function greet'))).toEqual([
      expect.stringMatching(/^ {2}src\/greet\.ts:1-3 {2}function greet {2}returns nothing {2}4\/5 failed: .*; survived: checks nothing$/u),
    ]);
    // The expected failure passes on the canary's throw, and the other tests' survivors are vouched for all the same.
    expect(answer.filter((row) => row.includes('canary'))).toEqual([]);
  }, 120_000);
});
