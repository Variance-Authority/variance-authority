import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { expect, it } from 'vitest';
import { checkout } from './ask-packages.fixture.js';
import { commands } from './select-native.fixture.js';

const two = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
const [a, b] = ['test/a.test.ts', 'test/b.test.ts'];
const body = { 'src/a.ts': two.replace('return 1;', 'return 9;') };
const lock = (version: string) => `# yarn lockfile v1\n\n\ninner@^1.0.0:\n  version "${version}"\n\nouter@^1.0.0:\n  version "1.0.0"\n  dependencies:\n    inner "^1.0.0"\n`;
const importsOuter = { 'yarn.lock': lock('1.0.0'), [b]: "import 'outer';\nimport '../src/b.js';\n" };
const bumped = { ...body, 'yarn.lock': lock('1.0.1') };

interface Case {
  readonly edit: Readonly<Record<string, string>>;
  readonly skip: readonly string[];
  /** What the commit holds beside, or in place of, the files every case has. */
  readonly base?: Readonly<Record<string, string>>;
  readonly suites?: Readonly<Record<string, object>>;
  readonly args?: readonly string[];
  /** How the change is handed over: a patch in a file, on standard input, or a revision to read it from. */
  readonly by?: 'file' | 'stdin' | 'since';
  /** The patch has lost its `index` lines, which name the texts it was made from. */
  readonly bare?: boolean;
  /** What the notes say of a repository with no commit, which git refuses to write into a tree. */
  readonly nested?: string;
  /** The Node command words this answer differently, so only the native answer is read. */
  readonly alone?: boolean;
}
const cases: Readonly<Record<string, Case>> = {
  'a function body is edited': { edit: body, skip: [b] },
  'the patch comes on standard input': { edit: body, skip: [b], by: 'stdin' },
  'the change is read since a revision': { edit: body, skip: [b], by: 'since' },
  'git cannot write a nested repository beside the edit': { edit: body, skip: [b], by: 'since', alone: true, nested: "git could not read part of the working state, which selects no test file: error: 'vendor/empty/' does not have a commit checked out" },
  'a function no test entered is edited': { edit: { 'src/a.ts': two.replace('return 2;', 'return 9;') }, skip: [a, b] },
  'a `before` file of the named suite is edited': { edit: body, skip: [], suites: { unit: { kind: 'unit', before: ['src/a.ts'] } }, args: ['--suite', 'unit'] },
  'a `before` file of one of two suites is edited': { edit: body, skip: [], suites: { unit: { kind: 'unit' }, other: { kind: 'e2e', before: ['src/a.ts'] } } },
  'a package a test imports is resolved differently': { base: importsOuter, edit: bumped, skip: [], alone: true },
  'a package no file imports is resolved differently': { base: { 'yarn.lock': lock('1.0.0') }, edit: bumped, skip: [b] },
  'the suite ignores a changed file': { edit: { ...body, 'src/b.ts': two.replace('return 1;', 'return 8;') }, skip: [b], suites: { unit: { kind: 'unit', ignore: ['src/b.ts'] } }, args: ['--suite', 'unit'], alone: true },
  'the suite declines relations': { edit: { ...body, 'src/new.ts': 'export const added = 1;\n' }, skip: [b], suites: { unit: { kind: 'unit', relations: false } }, args: ['--suite', 'unit'], alone: true },
  'the lockfile in the patch cannot be read': { base: { 'yarn.lock': lock('1.0.0') }, edit: { ...body, 'yarn.lock': 'not a lockfile\n' }, skip: [b] },
  'the patch names no blob to read its lockfile from': { base: { 'yarn.lock': lock('1.0.0') }, edit: bumped, skip: [b], bare: true },
  'a job is asked of a patch that names no blob to read its lockfile from': { base: { 'yarn.lock': lock('1.0.0') }, edit: bumped, skip: [], bare: true, suites: { unit: { kind: 'job' } }, args: ['--suite', 'unit'] },
  'a job is asked': { edit: body, skip: [b], suites: { unit: { kind: 'job' } }, args: ['--suite', 'unit'], alone: true },
  'a changed file is known to neither the journeys nor the graph': { edit: { ...body, 'late.txt': 'two\n' }, skip: [b] },
  'a test the journeys do not hold imports the changed file': { base: { 'test/new.test.ts': "import '../src/a.js';\n" }, edit: body, skip: [b] },
};

it.each(Object.keys(cases))('answers from a journey file with Node absent from PATH where %s', (name) => {
  const { edit, skip, base, suites = { unit: { kind: 'unit' } }, args = [], by = 'file', alone, bare, nested } = cases[name]!;
  const previous = process.cwd();
  const root = checkout({
    'variance.config.json': JSON.stringify({ suites }), 'src/a.ts': two, 'src/b.ts': two, 'yarn.lock': '# one\n', 'late.txt': 'one\n',
    [a]: "import '../src/a.js';\n", [b]: "import '../src/b.js';\n", ...base,
  });
  try {
    const region = (called: string, startLine: number, endLine: number, ...entered: number[]) =>
      ({ kind: 'function', name: called, path: called, startLine, endLine, source: true, crossings: entered.map((test) => ({ test, distance: 0 })) });
    writeFileSync(join(root, '.git/journeys.bin'), encodeAsSetExecutionIndex({
      tests: [a, b].map((file) => ({ id: `${file} > one`, file, name: 'one' })),
      modules: ['src/a.ts', 'src/b.ts'].map((file, test) => ({
        file, blocks: [{ ...region('', 1, 6, test), kind: 'module', loaded: true }, region('first', 1, 3, test), region('second', 4, 6)],
      })),
    }));
    for (const [file, text] of Object.entries(edit)) writeFileSync(join(root, file), text);
    execFileSync('git', ['add', '-N', '.'], { cwd: root });
    const made = execFileSync('git', ['diff', 'HEAD'], { cwd: root, encoding: 'utf8' });
    const patch = bare === true ? made.replaceAll(/^index .*\n/gmu, '') : made;
    writeFileSync(join(root, '.git/change.patch'), patch);
    if (nested !== undefined) execFileSync('git', ['init', '--quiet', 'vendor/empty'], { cwd: root });
    const change = { file: ['--diff', '.git/change.patch'], stdin: ['--diff', '-'], since: ['--since', 'HEAD'] }[by];
    const { native, oracle } = commands(root);
    for (const format of ['json', 'plain']) {
      const asked = ['select', '--execution', '.git/journeys.bin', '--format', format, ...change, ...args];
      const actual = native(asked, patch);
      expect(actual.status, actual.stderr).toBe(0);
      if (format === 'json') {
        const said = JSON.parse(actual.stdout) as { skip: unknown; readings?: { file: string }[] };
        expect(said.skip).toEqual(skip);
        const read = said.readings?.map((reading) => reading.file) ?? Object.keys(edit);
        expect(read).toEqual([...new Set(read)]);
        expect(read).toEqual(expect.arrayContaining(Object.keys(edit)));
      }
      if (nested !== undefined) expect(actual.stderr).toContain(nested);
      if (alone === true) continue;
      const expected = oracle(asked, patch);
      expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
    }
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});
