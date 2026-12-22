/// <depends path="../../../../cases/ts-jest-case/package.json" />
/// <depends path="../../../../cases/ts-jest-case/fixture/jest.config.mjs" />
/// <depends path="../../../../cases/ts-jest-case/fixture/tsconfig.json" />
/// <depends path="../../../../cases/ts-jest-case/fixture/test/later.case.ts" />
/// <depends path="../../../../cases/ts-jest-case/fixture/test/table.case.ts" />
/// <depends path="../../../../cases/ts-jest-case/fixture/test/total.case.ts" />
/// <depends path="../../../../cases/ts-jest-case/fixture/test/work.case.ts" />
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { provesRecorded, repository } from './proves-recorded.fixture.js';

// `variance proves` over a suite ts-jest compiles as a project runs it: diagnostics on, a strict tsconfig, so every
// text proves serves is type-checked before its test file runs.
const fixture = 'cases/ts-jest-case/fixture';

describe('variance proves under ts-jest with its diagnostics on', () => {
  const { proves, rowsOf } = provesRecorded(fixture, [
    process.execPath, resolve(repository, 'node_modules/jest/bin/jest.js'), '--config', resolve(repository, fixture, 'jest.config.mjs'), '--watchman=false', '--ci',
  ]);

  it('sounds the canary over a case that expects a throw, and judges typed functions a break empties at the lines the checkout holds', async () => {
    const answer = rowsOf(await proves('test/work.case.ts', 'src/work.ts'));

    expect(answer.filter((row) => row.includes('canary'))).toEqual([]);
    expect(answer.filter((row) => row.includes('function parse  returns nothing'))).toEqual([
      expect.stringMatching(/ {2}1\/1 failed: 1 at test\/work\.case\.ts:5$/u),
    ]);
    // The stop is in the served source.
    expect(answer.filter((row) => row.includes('function shout  returns nothing'))).toEqual([
      expect.stringMatching(/ {2}1\/1 failed: 1 at src\/work\.ts:18$/u),
    ]);
  }, 120_000);

  it('sounds the canary over a test that reaches a function only through work built in a describe body, and judges its fine breaks', async () => {
    const answer = rowsOf(await proves('test/total.case.ts', 'src/work.ts'));

    expect(answer.filter((row) => row.includes('canary') || row.includes('not tried'))).toEqual([]);
    expect(answer.filter((row) => /function total {2}`1` → `2`/u.test(row))).toEqual([
      expect.stringMatching(/ {2}2\/2 proven: 1 at test\/total\.case\.ts:13, 1 at test\/total\.case\.ts:9$/u),
    ]);
  }, 120_000);

  it('repeats the fine breaks of a timer\'s callback in shared runs, and sounds the canary', async () => {
    const answer = rowsOf(await proves('test/later.case.ts', 'src/later.ts'));

    expect(answer.filter((row) => row.includes('canary') || row.includes('not tried'))).toEqual([]);
    expect(answer.filter((row) => /function later\/setTimeout\.arg0 {2}`2` → `3`/u.test(row))).toEqual([
      expect.stringMatching(/ {2}1\/1 proven: 1 at test\/later\.case\.ts:6$/u),
    ]);
  }, 120_000);

  it('removes each entry of a table whose tuple type is written, and sounds the canary', async () => {
    const answer = rowsOf(await proves('test/table.case.ts', 'src/table.ts'));

    expect(answer.filter((row) => row.includes('canary') || row.includes('not tried'))).toEqual([]);
    expect(answer.filter((row) => row.includes('function fields  entry '))).toEqual([
      "  src/table.ts:3  function fields  entry `['first', 1]` removed at column 5  1/1 proven: 1 at test/table.case.ts:5",
      "  src/table.ts:4  function fields  entry `['second', 2]` removed at column 5  0/1 proven; survived: reads the first field",
    ]);
  }, 120_000);

  it('judges every break of a file whose arrays have the type their entries give them, though a removed entry changes it', async () => {
    const answer = rowsOf(await proves('test/table.case.ts', 'src/table.ts'));

    expect(answer.filter((row) => /not tried|not judged/u.test(row))).toEqual([]);
    expect(answer.filter((row) => /function sized {2}entry /u.test(row))).toEqual([
      expect.stringMatching(/entry `count > 0` removed at column \d+ {2}1\/1 proven/u),
      expect.stringMatching(/entry `'many'` removed at column \d+ {2}1\/1 proven/u),
    ]);
    expect(answer.filter((row) => /function twice {2}/u.test(row)).length).toBeGreaterThan(1);
  }, 120_000);
});
