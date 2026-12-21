import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { at, jestSelection } from './__fixtures__/jest-selection.js';
import { INSTRUMENTATION_ID } from '../instrument/identity.js';
import { writeTestCoverage } from './coverage-snapshot.js';

// The order a real Jest starts the files in, over a record that times them and
// a cache that remembers nothing.
const { directory, runWith } = jestSelection();

/** The files in the order a one-worker Jest printed them, which is the order they ran in. */
const started = (stderr: string): readonly string[] =>
  [...stderr.matchAll(/^PASS .*test\/(\w+)\.case\.ts/gm)].map((line) => line[1]!);

describe('a Jest run over a record that times its files', () => {
  it.each([
    ['one', { alpha: 10, beta: 400, delta: 30, each: 90, gamma: 200 }],
    ['other', { alpha: 400, beta: 10, delta: 200, each: 90, gamma: 30 }],
  ])('starts the longest recorded first: record %s', async (name, recorded) => {
    await writeTestCoverage(resolve(directory(), `${name}.bin`), {
      version: 3,
      instrumentation: INSTRUMENTATION_ID,
      commit: 'a'.repeat(40),
      tests: Object.entries(recorded).map(([file, duration]) => ({ file: at(`test/${file}.case.ts`), complete: true, preconditions: [], duration })),
      modules: [],
    });

    const { stderr } = await runWith(name, {}, '--runInBand', '--no-cache');

    expect(started(stderr)).toEqual(Object.entries(recorded).sort(([, one], [, other]) => other - one).map(([file]) => file));
  });
});
