import { describe, expect, it } from 'vitest';
import { relationsOfFiles, type FileRecord } from '@variance-authority/core/relate';
import { coverage } from './__fixtures__/coverage.js';
import { encodeTestCoverage } from './format.js';
import { openTestCoverage } from './format-view.js';
import type { ExecutionNarrowingOptions } from './narrowing.js';
import { narrowByExecutionFromView } from './select.js';
import type { StartedProgram } from './started-programs.js';

/** `alpha` and `beta` each start `src/cli.ts`, `alpha` through a helper; the program loads `src/aaa.ts`, which only `aaa` entered, and `src/deep.ts` behind it. */

const ALPHA = 'test/alpha.test.ts';
const BETA = 'test/beta.test.ts';
const AAA = 'test/aaa.test.ts';
const HELPER = 'test/helper.ts';
const CLI = 'src/cli.ts';

const FILES: readonly FileRecord[] = [
  { file: CLI, edges: [{ to: 'src/aaa.ts', kind: 'imports' }, { to: 'src/types.ts', kind: 'type' }] },
  { file: 'src/aaa.ts', edges: [{ to: 'src/deep.ts', kind: 'imports' }] },
  { file: 'src/deep.ts' },
  { file: 'src/types.ts' },
  { file: HELPER },
];

const STARTED: Readonly<Record<string, readonly StartedProgram[]>> = {
  [ALPHA]: [{ caller: HELPER, program: CLI }],
  [BETA]: [{ caller: BETA, program: CLI }],
};

function changing(file: string, options: ExecutionNarrowingOptions = {}, files = FILES, started = STARTED) {
  const recorded = { ...coverage, tests: coverage.tests.map((test) => ({ ...test, startedPrograms: started[test.file] ?? [] })) };
  const diff = `--- a/${file}\n+++ b/${file}\n@@ -1,1 +1,1 @@\n-old\n+new`;
  return narrowByExecutionFromView(openTestCoverage(encodeTestCoverage(recorded)), diff, { relations: relationsOfFiles(files), ...options });
}

describe('a changed file that a started Node program loads', () => {
  it('runs each test that started the program, by the path through it to the module that started it', () => {
    expect(changing('src/deep.ts').because).toEqual(expect.arrayContaining([
      { test: ALPHA, via: [{ kind: 'importer', trail: ['src/deep.ts', CLI, HELPER] }] },
      { test: BETA, via: [{ kind: 'importer', trail: ['src/deep.ts', CLI, BETA] }] },
    ]));
  });

  it('names the program once where it is the file that changed', () => {
    expect(changing(CLI).because).toEqual([
      { test: ALPHA, via: [{ kind: 'importer', trail: [CLI, HELPER] }] },
      { test: BETA, via: [{ kind: 'importer', trail: [CLI, BETA] }] },
    ]);
  });

  it('runs them beside the tests that entered the file', () => {
    expect(changing('src/aaa.ts').entered).toEqual([AAA, ALPHA, BETA]);
  });

  it('runs none for a file the program imports only for its types', () => {
    expect(changing('src/types.ts').entered).toEqual([]);
  });

  it('runs none for a file the suite ignores, and follows the program where the suite declines relations', () => {
    expect(changing('src/deep.ts', { ignore: ['src/deep.ts'] }).entered).toEqual([]);
    expect(changing('src/deep.ts', { unmeasured: 'nothing' }).entered).toEqual([ALPHA, BETA]);
  });

  it('says one reason once where the module also declares the program', () => {
    const files = FILES.map((file) => (file.file === HELPER ? { file: HELPER, edges: [{ to: CLI, kind: 'depends' as const }] } : file));
    const loading = files.concat({ file: ALPHA, edges: [{ to: HELPER, kind: 'imports' }] });
    expect(changing('src/deep.ts', {}, loading).because?.find(({ test }) => test === ALPHA)).toEqual(
      { test: ALPHA, via: [{ kind: 'importer', trail: ['src/deep.ts', CLI, HELPER, ALPHA] }] },
    );
  });

  it('follows what it can read of a program it cannot read whole, and still names the program', () => {
    const files = FILES.map((file) => (file.file === CLI ? { ...file, unknown: 'an import() whose specifier is not a literal' } : file));
    expect(changing('src/deep.ts', {}, files)).toMatchObject({ entered: [AAA, ALPHA, BETA], unfollowed: [{ test: ALPHA }, { test: BETA }] });
  });

  it('runs a program no source index holds only for its own file', () => {
    const started = { [ALPHA]: [{ caller: HELPER, program: 'bin/tool' }] };
    expect(changing('bin/tool', {}, FILES, started)).toMatchObject({ entered: [ALPHA], unread: [] });
    expect(changing('src/deep.ts', {}, FILES, started)).toMatchObject({ whole: [AAA, ALPHA, BETA], entered: [AAA], unfollowed: [{ test: ALPHA }] });
  });
});
