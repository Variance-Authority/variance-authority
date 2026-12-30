import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun } from '@variance-authority/sense/landing';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { mainlineReadRoot, writeFetchedMainline } from '@variance-authority/sense/mainline';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { expect, it } from 'vitest';
import { checkout } from './ask-packages.fixture.js';
import { commands } from './select-native.fixture.js';

it.each([
  { format: 'plain', edit: 'handed' },
  { format: 'json', edit: 'handed' },
  { format: 'json', edit: 'stdin' },
  { format: 'plain', edit: 'body' },
  { format: 'json', edit: 'comment' },
  { format: 'plain', edit: 'loaded' },
  { format: 'json', edit: 'since' },
  { format: 'plain', edit: 'declared' },
  { format: 'json', edit: 'load' },
  { format: 'json', edit: 'ignore-install' },
  { format: 'plain', edit: 'paths' },
  { format: 'plain', edit: 'unified' },
  { format: 'plain', edit: 'empty' },
  { format: 'plain', edit: 'since-empty' },
])('selects a $edit patch from a journey in $format with Node absent from PATH', ({ format, edit }) => {
  const previous = process.cwd();
  const file = 'packages/lib/src/choose.ts';
  const source = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
  const tests = ['test/first.test.ts', 'test/second.test.ts'];
  const root = checkout({
    [file]: source,
    [tests[0]!]: "import '../packages/lib/src/choose.js';\n",
    ...(edit === 'ignore-install' ? {
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', ignore: ['yarn.lock'] } } }),
      'yarn.lock': '# yarn lockfile v1\n\nwidget@^1:\n  version "1.0.0"\n',
      [file]: "import 'widget';\n" + source,
    } : {}),
    ...(edit === 'declared' ? { [tests[1]!]: '/// <depends path="../packages/lib/src/choose.ts" />\n' } : {}),
    ...(edit === 'since' ? { 'yarn.lock': '# yarn lockfile v1\n' } : {}),
  });
  try {
    const execution = '.git/journey.bin';
    writeFileSync(execution, encodeAsSetExecutionIndex({
      tests: tests.map((file, index) => ({ id: String(index), name: file, file })),
      modules: [{ file, blocks: [
        { kind: 'function', name: 'first', path: 'first', startLine: 1, endLine: 3, source: true,
          ...(edit === 'loaded' ? { loaded: true, crossings: [] } : { crossings: [{ test: 0, distance: 0 }] }) },
        { kind: 'function', name: 'second', path: 'second', startLine: 4, endLine: 6, source: true, crossings: [{ test: 1, distance: 0 }] },
      ] }],
    }));
    const handed = [
      `diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`,
      '@@ -1,6 +1,6 @@', ' export function first() {', '-  return 1;', '+  return 9;',
      ' }', ' export function second() {', '   return 2;', ' }', '',
    ].join('\n');
    const fromGit = edit === 'body' || edit === 'comment' || edit === 'since' || edit === 'load';
    if (fromGit) {
      const revised = edit === 'load' ? `console.log('loaded');\n${source}`
        : source.replace('return 1;', edit === 'comment' ? 'return 1; // unchanged at runtime' : 'return 9;');
      writeFileSync(file, revised);
    }
    const patch = '.git/change.patch';
    const since = edit === 'since' || edit === 'since-empty';
    const change = since ? ['--since', 'HEAD'] : ['--diff', edit === 'stdin' || edit === 'empty' ? '-' : patch];
    if (edit === 'ignore-install') {
      writeFileSync('yarn.lock', '# yarn lockfile v1\n\nwidget@^1:\n  version "1.1.0"\n');
      writeFileSync(patch, execFileSync('git', ['diff', '--', 'yarn.lock']));
    } else if (edit === 'paths') writeFileSync(patch, `${file}\n`);
    else if (edit === 'unified') writeFileSync(patch, handed.slice(handed.indexOf('\n') + 1));
    else if (!since && edit !== 'stdin' && edit !== 'empty') writeFileSync(patch, fromGit ? execFileSync('git', ['diff', '--', file]) : handed);
    const args = ['select', '--execution', execution, ...change, '--format', format];
    const { native, oracle } = commands(root);
    const input = edit === 'stdin' ? handed : edit === 'empty' ? '' : undefined;
    const actual = native(args, input);
    const expected = oracle(args, input);
    if (edit === 'paths' || edit === 'unified' || edit === 'empty' || edit === 'since-empty') {
      expect(expected.status, expected.stderr).toBe(2);
      const refusal = expected.stderr.split('\n')[0]!;
      expect(refusal).toContain(edit === 'unified' ? 'plain unified diff' : 'list of paths');
      expect([actual.status, actual.stdout, actual.stderr.split('\n')[0]]).toEqual([2, '', refusal]);
      expect(actual.stderr.split(refusal)).toHaveLength(2);
      return;
    }
    expect(expected.status, expected.stderr).toBe(0);
    if (format === 'plain') expect(expected.stdout).toBe(edit === 'declared' ? '' : `${tests[1]}\n`);
    else expect(JSON.parse(expected.stdout)).toMatchObject({ ground: 'read', skip: edit === 'comment' ? tests : edit === 'ignore-install' ? [] : [tests[1]] });
    expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});

it.each(['clean', 'body', 'comment', 'handed', 'stale', 'precondition', 'landed', 'missing', 'case-only', 'before-read', 'before-clear', 'file-use', 'mocked', 'distance', 'distance-bom', 'ignore-lockfile', 'ignore-exception', 'ignore-dot', 'ignore-globstar-root', 'ignore-globstar-after-star', 'ignore-hidden', 'handed-manifest', 'external-record', 'local-record', 'retired-probes', 'load-probes', 'handed-no-commit', 'named-shared-current', 'named-shared-retired', 'named-shared-retired-uncached'] as const)(
  'reads the named suite coverage against a %s change',
  async (edit) => {
    const previous = process.cwd();
    const file = 'src/widget.ts';
    const source = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
    const tests = ['test/first.test.ts', 'test/incomplete.test.ts', 'test/second.test.ts'] as const;
    const handed = edit === 'handed' || edit === 'handed-manifest' || edit === 'handed-no-commit';
    const shared = edit.startsWith('named-shared-');
    const suite = shared ? edit : 'unit';
    const explicit = shared || edit === 'external-record' || edit === 'local-record';
    const before = edit === 'before-read' || edit === 'before-clear' ? ['src/setup.ts'] : undefined;
    const ignore = edit === 'ignore-lockfile' ? ['yarn.lock'] : edit === 'ignore-exception' ? ['src/*.ts', '!src/@(widget|other).ts']
      : edit === 'ignore-dot' ? ['src/*', '!./src/widget.ts']
      : edit === 'ignore-globstar-root' ? ['src/*', '!src/widget.ts/**/**']
      : edit === 'ignore-globstar-after-star' ? ['src/wid*/**']
      : edit === 'ignore-hidden' ? ['**/*.*', '!*/widget.ts'] : undefined;
    const lockfile = (version: string) => `# yarn lockfile v1\n\nwidget@^1:\n  version "${version}"\n`;
    const root = checkout({
      'variance.config.json': JSON.stringify({
        suites: { [suite]: { kind: 'unit', before, ignore, ...(shared ? { carry: 'share' } : {}), ...(edit === 'file-use' ? { precision: 'file-use' } : {}) }, ...(handed || explicit ? {} : { other: { kind: 'integration' } }) },
      }),
      [file]: source,
      ...(edit === 'ignore-hidden' ? { 'src/.hidden.ts': 'export const hidden = 1;\n' } : {}),
      ...(edit === 'ignore-lockfile' ? { 'yarn.lock': lockfile('1.0.0') } : {}),
      ...(before === undefined ? {} : { 'src/setup.ts': edit === 'before-read' ? "import './widget.js';\n" : 'export const setup = 1;\n' }),
      ...Object.fromEntries(tests.map((test, index) => [
        test,
        "import '../src/widget.js';\n" + (edit === 'mocked' && index === 0 ? "vi.mock('../src/widget.js');\n" : '') +
          (edit === 'ignore-lockfile' && index === 0 ? "import 'widget';\n" : ''),
      ])),
    });
    try {
      const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
      const journal = explicit ? join(root, '.git', edit === 'local-record' ? 'coverage.local.bin' : 'coverage.va')
        : testCoverageFile(root, { suite });
      mkdirSync(dirname(journal), { recursive: true });
      const retired = edit === 'retired-probes' || edit.startsWith('named-shared-retired');
      const coverage: TestCoverage = {
        version: 3, instrumentation: retired ? 'sense:instrument/presence-v5' : edit === 'load-probes' ? 'sense:instrument/loads-v1' : INSTRUMENTATION_ID,
        ...(edit === 'handed-no-commit' ? {} : { commit }),
        tests: tests.map((file, index) => ({
          file, complete: index !== 1,
          preconditions: edit === 'precondition' && index === 2 ? [{ name: 'src/widget.ts', digest: digestString(source) }] : [],
        })),
        modules: [{
          file, instrumented: true, sourceDigest: digestString(edit === 'stale' ? source + '\n' : source),
          blocks: [
            { ordinal: 0, kind: 'module', name: file, path: 'module', startLine: 1, endLine: 6, source: true, digest: digestString(file), testFiles: [...tests] },
            { ordinal: 1, kind: 'function', name: 'first', path: 'first', startLine: 1, endLine: 3, source: true, digest: digestString('first'), testFiles: [tests[0]!], ...(edit === 'mocked' ? { loadedBy: [tests[0]!] } : {}) },
            { ordinal: 2, kind: 'function', name: 'second', path: 'second', startLine: 4, endLine: 6, source: true, digest: digestString('second'), testFiles: [tests[2]!] },
          ],
        }],
      };
      if (edit === 'case-only') writeFileSync(journal, recordOfCases({ index: encodeAsSetExecutionIndex({ tests: [], modules: [] }) }));
      else if (edit === 'landed') await landRun(journal, coverage, root);
      else if (edit !== 'missing') await writeTestCoverage(journal, coverage);
      if (explicit) writeFileSync(commitRunsFile(journal), JSON.stringify({ commit, files: tests }));
      const published = join(mainlineReadRoot(cacheRootFor(root), suite), commit, 'coverage.bin');
      if (shared && edit !== 'named-shared-retired-uncached') {
        await writeTestCoverage(published, { ...coverage, instrumentation: INSTRUMENTATION_ID });
        await writeFetchedMainline(cacheRootFor(root), suite, { mainline: 'main', commit, fetched: new Date().toISOString() });
      }
      const { native, oracle, withNode, nodeCli } = commands(root);
      if (edit === 'ignore-hidden') writeFileSync('src/.hidden.ts', 'export const hidden = 2;\n');
      if (edit === 'ignore-lockfile') writeFileSync('yarn.lock', lockfile('1.1.0'));
      else if (edit === 'handed-manifest') {
        writeFileSync('src/package.json', '{"type":"module"}\n');
        execFileSync('git', ['add', '--', 'src/package.json']);
      } else if (edit !== 'clean' && edit !== 'missing' && edit !== 'case-only') writeFileSync(file, source.replace('return 1;', edit === 'comment' ? 'return 1; // same' : 'return 9;'));
      const patch = '.git/change.patch';
      if (handed) writeFileSync(patch, execFileSync('git', edit === 'handed-manifest' ? ['diff', '--cached', '--', 'src/package.json'] : ['diff', '--', file]));
      if (edit !== 'case-only' && edit !== 'missing') {
        const indexed = oracle(['index', '--wait']);
        expect(indexed.status, indexed.stderr).toBe(0);
      }
      const args = ['select', '--format', 'json', ...(handed ? ['--execution', journal, '--diff', patch] : explicit ? ['--execution', journal] : ['--suite', suite])];
      if (edit === 'distance' || edit === 'retired-probes') args.push('--at-distance', '0-');
      if (edit === 'distance-bom') args.push('--at-distance', '\uFEFF0-');
      const expected = oracle(args);
      expect(expected.status, expected.stderr).toBe(0);
      if (edit === 'missing' || edit === 'case-only') {
        expect(JSON.parse(expected.stdout)).toMatchObject({ ground: edit === 'missing' ? 'no-journal' : 'no-coverage', skip: [...tests], only: [], journal: { at: journal } });
      } else if (edit === 'before-read') {
        expect(JSON.parse(expected.stdout)).toMatchObject({ ground: 'before', skip: [], rests: [file] });
      } else {
        expect(JSON.parse(expected.stdout)).toMatchObject({
          ground: 'read',
          skip: edit === 'clean' || edit === 'comment' || edit === 'mocked' ? [tests[0], tests[2]] : edit === 'stale' || edit === 'precondition' || edit === 'file-use' || edit === 'handed-manifest' || edit === 'handed-no-commit' ? [] : [tests[2]],
          journal: { at: journal, ...(edit === 'handed-no-commit' ? {} : { commit }) },
        });
      }
      const actual = edit === 'ignore-exception' || edit === 'named-shared-retired' ? withNode(args) : native(args);
      expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
      if (edit === 'ignore-hidden' || edit === 'ignore-globstar-after-star') {
        const node = nodeCli(args);
        expect([node.status, node.stdout, node.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
        expect(JSON.parse(actual.stdout).ignored).toEqual(edit === 'ignore-hidden' ? ['src/.hidden.ts'] : []);
      }
      if (edit === 'distance-bom') {
        const large = [...args.slice(0, -1), '1152921504606847000'];
        const [expectedLarge, actualLarge] = [oracle(large), native(large)];
        expect(expectedLarge.status, expectedLarge.stderr).toBe(0);
        expect([actualLarge.status, actualLarge.stdout, actualLarge.stderr]).toEqual([expectedLarge.status, expectedLarge.stdout, expectedLarge.stderr]);
      }
      if (edit === 'ignore-lockfile') expect(JSON.parse(actual.stdout).install).toMatchObject({ packages: ['widget'] });
      if (edit === 'ignore-exception' || edit === 'ignore-dot' || edit === 'ignore-globstar-root') expect(JSON.parse(actual.stdout).ignored).toEqual([]);
      if (edit === 'handed-manifest') expect(JSON.parse(actual.stdout).install).toMatchObject({ moved: ['src/package.json'] });
      if (edit === 'external-record') expect(actual.stderr).not.toContain('no runs record lies beside the snapshot');
      if (edit === 'local-record') expect(actual.stderr).toContain('no runs record lies beside the snapshot');
      if (edit === 'retired-probes') expect(actual.stderr).toContain('was cut under the probes `sense:instrument/presence-v5`');
      if (edit === 'load-probes') expect(actual.stderr).not.toContain('was cut under the probes');
      if (edit === 'named-shared-retired') expect(actual.stderr).toContain(`is on this machine at \`${published}\``);
      if (edit === 'named-shared-retired-uncached') {
        expect(actual.stderr).toContain('was cut under the probes');
        mkdirSync(dirname(dirname(published)), { recursive: true });
        const emptyCache = native(args);
        expect([emptyCache.status, emptyCache.stdout, emptyCache.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
        writeFileSync(join(root, '.git', 'git-path', process.platform === 'win32' ? 'node.exe' : 'node'), '');
        const unusableNode = native(args);
        expect([unusableNode.status, unusableNode.stdout, unusableNode.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
      }
      if (edit === 'handed-no-commit') expect(actual.stderr).toContain('the journal names no commit');
      if (edit === 'handed') {
        const conflict = native([...args, '--suite', 'unit']);
        expect([conflict.status, conflict.stdout]).toEqual([2, '']);
        expect(conflict.stderr.split('\n')[0]).toBe('--suite and --execution both name the record; pass one');
      }
    } finally {
      process.chdir(previous);
      rmSync(root, { recursive: true, force: true });
    }
  },
);

const fallbacks = [
  'no-record', 'nothing-changed', 'no-coverage', 'nothing-whole', 'before', 'since', 'no-index', 'unindexed-text',
  'job', 'job-no-coverage', 'job-nothing-whole', 'job-partial', 'job-before',
  'precision-file', 'partial', 'changed-test', 'recorded-test', 'added-test', 'added-file', 'added-export', 'added-effect', 'added-text',
  'values-read', 'values-exported', 'values-gone', 'values-whole', 'deleted-file', 'unheld', 'unheld-values', 'unheld-load', 'unheld-comment', 'text',
  // The same, by a suite that declines relations.
  ...(['no-record', 'job-partial', 'partial', 'changed-test', 'recorded-test', 'added-test', 'added-export', 'values-exported', 'deleted-file', 'unheld', 'text'] as const).map((edit) => `declined-${edit}` as const),
] as const;

it.each(fallbacks.flatMap((edit) => (['plain', 'json'] as const).map((format) => ({ edit, format }))))(
  'falls back to imports for $edit in $format with Node absent from PATH',
  async ({ edit: name, format }) => {
    const previous = process.cwd();
    const declines = name.startsWith('declined-');
    const edit = declines ? name.slice('declined-'.length) : name;
    const values = edit.startsWith('values');
    const widget = `${values ? 'const step = 1;\n' : ''}export function first() {\n  return ${values ? 'step' : '1'};\n}\nexport const size = 2;\n`;
    const plain = 'export const plain = 1;\nexport function named() {\n  return plain;\n}\n';
    const sources = { 'src/widget.ts': widget, 'src/gone.ts': 'export const gone = 1;\n', 'src/plain.ts': plain };
    const tests = {
      'test/first.test.ts': "import { first } from '../src/widget.js';\nfirst();\n",
      'test/gone.test.ts': "import { gone } from '../src/gone.js';\nvoid gone;\n",
      'test/plain.test.ts': "import { plain } from '../src/plain.js';\nvoid plain;\n",
      // The record holds none of these.
      'test/near.test.ts': "import { first } from '../src/widget.js';\nfirst();\n",
      'test/far.test.ts': "import { gone } from '../src/gone.js';\nvoid gone;\n",
    };
    const job = edit.startsWith('job');
    const root = checkout({
      'variance.config.json': JSON.stringify({
        suites: { unit: {
          kind: job ? 'job' : 'unit',
          ...(edit.endsWith('before') ? { before: ['src/widget.ts'] } : {}),
          ...(edit === 'precision-file' ? { precision: 'file' } : {}),
          ...(declines ? { relations: false } : {}),
        } },
      }),
      'notes.txt': 'one\n',
      ...sources,
      ...tests,
      // Its readers cannot be told apart, for it does not parse, so its importers answer for all of it.
      ...(edit === 'values-whole' ? {
        'src/all.ts': "import { size } from './widget.js';\nvoid size;\nreturn;\n",
        'test/gone.test.ts': "import '../src/all.js';\n",
      } : {}),
    });
    try {
      const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
      const journal = testCoverageFile(root, { suite: 'unit' });
      mkdirSync(dirname(journal), { recursive: true });
      const held = ['test/first.test.ts', 'test/gone.test.ts', 'test/plain.test.ts'];
      const whole = !edit.endsWith('nothing-whole');
      const rowed = [['src/widget.ts', held[0]!], ['src/gone.ts', held[1]!]] as const;
      const coverage: TestCoverage = {
        version: 3, instrumentation: INSTRUMENTATION_ID, commit,
        tests: held.map((file) => ({ file, complete: whole, preconditions: [] })),
        modules: rowed.map(([file, test]) => ({
          file, instrumented: true, sourceDigest: digestString(sources[file]),
          blocks: [{ ordinal: 0, kind: 'module', name: file, path: 'module', startLine: 1, endLine: sources[file].split('\n').length - 1, source: true, digest: digestString(file), testFiles: values ? held.slice(0, 2) : [test] },
            ...(values && file === 'src/widget.ts' ? [{ ordinal: 1, kind: 'function' as const, name: 'first', path: 'first', startLine: 2, endLine: 4, source: true, digest: digestString('first'), testFiles: [test] }] : []),
          ],
        })),
      };
      const absent = ['no-record', 'nothing-changed', 'before', 'since', 'no-index', 'unindexed-text', 'job'].includes(edit);
      if (edit.endsWith('no-coverage')) writeFileSync(journal, recordOfCases({ index: encodeAsSetExecutionIndex({ tests: [], modules: [] }) }));
      else if (!absent) await writeTestCoverage(journal, coverage);

      if (edit === 'no-index') {
        // CI reads its change from the mainline alone, never from HEAD.
        execFileSync('git', ['update-ref', 'refs/remotes/origin/main', commit]);
        execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);
      }
      const { native, oracle } = commands(root, edit === 'no-index' ? 'true' : 'false');
      const write = (file: string, text: string) => writeFileSync(join(root, file), text);
      if (edit === 'changed-test') write('test/near.test.ts', "import { first } from '../src/widget.js';\nfirst(1);\n");
      else if (edit === 'recorded-test') write('test/first.test.ts', "import { first } from '../src/widget.js';\nfirst(1);\n");
      else if (edit === 'added-test') write('test/added.test.ts', "import { gone } from '../src/gone.js';\nvoid gone;\n");
      else if (edit === 'added-text') write('added.txt', 'one\n');
      else if (edit === 'added-file') write('src/added.ts', 'const added = 1;\nvoid added;\n');
      else if (edit === 'added-export' || edit === 'added-effect') {
        write('src/added.ts', `${edit === 'added-effect' ? 'globalThis.added = 1;\n' : ''}export const added = 1;\n`);
        write('src/widget.ts', `import { added } from './added.js';\n${widget.replace('return 1;', 'return added;')}`);
      } else if (edit === 'deleted-file') {
        rmSync(join(root, 'src/gone.ts'));
      } else if (edit === 'unheld') write('src/plain.ts', plain.replace('return plain;', 'return plain + 1;'));
      else if (edit === 'values-read') write('src/widget.ts', widget.replace('step = 1', 'step = 2'));
      else if (edit === 'values-exported' || edit === 'values-whole') write('src/widget.ts', widget.replace('size = 2', 'size = 3'));
      else if (edit === 'values-gone') write('src/widget.ts', widget.replace('size = 2', 'sized = 2'));
      else if (edit === 'unheld-values') write('src/plain.ts', plain.replace('plain = 1', 'plain = 2'));
      else if (edit === 'unheld-load') write('src/plain.ts', `globalThis.loaded = 1;\n${plain}`);
      else if (edit === 'unheld-comment') write('src/plain.ts', `// same\n${plain}`);
      else if (edit === 'text' || edit === 'unindexed-text') write('notes.txt', 'two\n');
      else if (edit !== 'nothing-changed') write('src/widget.ts', widget.replace('return 1;', 'return 9;'));

      const args = ['select', '--suite', 'unit', '--format', format, ...(edit === 'since' ? ['--since', 'HEAD'] : [])];
      const actual = native(args);
      const expected = oracle(args);
      expect(expected.status, expected.stderr).toBe(0);
      if (name === 'declined-unheld' && format === 'json') {
        expect(JSON.parse(expected.stdout)).toMatchObject({ skip: ['far', 'first', 'gone', 'near', 'plain'].map((test) => `test/${test}.test.ts`), unread: [], declined: ['src/plain.ts'] });
      }
      if (name === 'values-exported' || name === 'values-whole') expect(expected.stderr.includes('unseen test/gone.test.ts')).toBe(edit === 'values-exported');
      expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
    } finally {
      process.chdir(previous);
      rmSync(root, { recursive: true, force: true });
    }
  },
);

const two = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
const [first, second] = [two.replace('return 1;', 'return 9;'), two.replace('return 2;', 'return 8;')];
const [mine, theirs, both] = ['test/mine.test.ts', 'test/theirs.test.ts', 'test/both.test.ts'];
interface Side { readonly main?: Readonly<Record<string, string | null>>; readonly topic?: Readonly<Record<string, string | null>> }
interface Split extends Side {
  /** What the oracle skips. */
  readonly skip: readonly string[];
  readonly suite?: Readonly<Record<string, unknown>>;
  readonly shape?: 'merged' | 'uncommitted' | 'on-main' | 'unrelated' | 'execution' | 'stale' | 'partial';
}
const theirsMoved = { 'src/theirs.ts': first };
const mineMoved = { 'src/mine.ts': first };
// `src/both.ts` is read by `both` in its first function, and by `second` in its second.
const splits: Readonly<Record<string, Split>> = {
  'only the mainline changed a file': { main: theirsMoved, topic: mineMoved, skip: [both, 'test/second.test.ts', theirs] },
  'both changed different regions of one file': { main: { 'src/both.ts': second }, topic: { 'src/both.ts': second.replace('return 1;', 'return 9;') }, skip: [mine, 'test/second.test.ts', theirs] },
  'both changed the same region': { main: { 'src/both.ts': first }, topic: { 'src/both.ts': two.replace('return 1;', 'return 7;') }, skip: [mine, 'test/second.test.ts', theirs] },
  'the branch reverted a region to its recorded text': { main: { 'src/both.ts': first, ...theirsMoved }, topic: { 'src/both.ts': two }, skip: [both, mine, 'test/second.test.ts', theirs] },
  'the branch added a file and its test': { main: theirsMoved, topic: { 'src/new.ts': first, 'test/new.test.ts': "import '../src/new.js';\n" }, skip: [both, mine, 'test/second.test.ts', theirs] },
  'the branch deleted a file': { main: theirsMoved, topic: { 'src/mine.ts': null }, skip: [both, 'test/second.test.ts', theirs] },
  'the branch merged the mainline': { main: theirsMoved, topic: mineMoved, shape: 'merged', skip: [both, 'test/second.test.ts', theirs] },
  'the branch holds edits and no commit': { main: theirsMoved, topic: mineMoved, shape: 'uncommitted', skip: [both, 'test/second.test.ts', theirs] },
  'the mainline itself is checked out': { main: theirsMoved, topic: mineMoved, shape: 'on-main', skip: [both, 'test/second.test.ts'] },
  'the branch shares no commit with the mainline': { main: theirsMoved, topic: mineMoved, shape: 'unrelated', skip: [both, 'test/second.test.ts'] },
  'the branch changed nothing': { main: theirsMoved, shape: 'uncommitted', skip: [both, mine, 'test/second.test.ts'] },
  'the record is named by its path': { main: theirsMoved, topic: mineMoved, shape: 'execution', skip: [both, 'test/second.test.ts', theirs] },
  'each side added a test the record does not hold': {
    main: { ...theirsMoved, 'test/their-new.test.ts': "import '../src/theirs.js';\n" },
    topic: { ...mineMoved, 'test/my-new.test.ts': "import '../src/mine.js';\n" }, skip: [both, 'test/second.test.ts', 'test/their-new.test.ts', theirs],
  },
  'the mainline joined its file to the one the branch changed': { main: { 'src/theirs.ts': `import './mine.js';\n${first}` }, topic: mineMoved, skip: [both, 'test/second.test.ts'] },
  'the mainline created the file the branch changed': { main: { 'src/new.ts': two, ...theirsMoved }, topic: { 'src/new.ts': first }, skip: [both, mine, 'test/second.test.ts', theirs] },
  'the branch edited a file the mainline created and a recorded test reaches': {
    main: { 'src/new.ts': two, 'src/theirs.ts': `import './new.js';\n${two}` }, topic: { 'src/new.ts': first }, skip: [both, mine, 'test/second.test.ts'],
  },
  'the mainline deleted the file the branch restored': { main: { 'src/both.ts': null, ...theirsMoved }, topic: { 'src/both.ts': two }, skip: [both, mine, 'test/second.test.ts', theirs] },
  'the suite declines relations, and the branch edited a file the mainline created': {
    main: { 'src/new.ts': two, ...theirsMoved }, topic: { 'src/new.ts': first, ...mineMoved }, skip: [both, 'test/second.test.ts', theirs], suite: { relations: false },
  },
  'the branch wrote a comment where the mainline changed the file': { main: { 'src/both.ts': second }, topic: { 'src/both.ts': second.replace('return 1;', 'return 1; // same') }, skip: [mine, 'test/second.test.ts', theirs] },
  'the branch inserted a type where the mainline changed the file': { main: { 'src/both.ts': second }, topic: { 'src/both.ts': second.replace('export function second', 'export type Size = number;\nexport function second'), ...mineMoved }, skip: [theirs, both, 'test/second.test.ts'].sort() },
  'the branch inserted a statement where the mainline changed the file': { main: { 'src/both.ts': second }, topic: { 'src/both.ts': second.replace('  return 1;', '  void 0;\n  return 1;') }, skip: [mine, theirs] },
  'the branch removed what the mainline inserted': { main: { 'src/both.ts': two.replace('  return 1;', '  void 0;\n  return 1;').replace('return 2;', 'return 8;') }, topic: { 'src/both.ts': second }, skip: [both, mine, theirs] },
  'the record was cut from another text': { main: { 'src/both.ts': second }, topic: { 'src/both.ts': second.replace('return 1;', 'return 9;') }, shape: 'stale', skip: [mine, theirs] },
  'the record holds no whole test': { main: theirsMoved, topic: mineMoved, shape: 'partial', skip: [] },
  'the mainline changed what the suite rests on': { main: { 'src/setup.ts': 'export const setup = 2;\n' }, topic: mineMoved, suite: { before: ['src/setup.ts'] }, skip: [both, 'test/second.test.ts', theirs] },
  'the branch changed what the suite rests on': { main: theirsMoved, topic: { 'src/setup.ts': 'export const setup = 2;\n' }, suite: { before: ['src/setup.ts'] }, skip: [] },
  'the suite is measured by the file': { main: theirsMoved, topic: mineMoved, suite: { precision: 'file-use' }, skip: [both, 'test/second.test.ts', theirs] },
  'the suite adds what imports a changed file': { main: theirsMoved, topic: mineMoved, suite: { precision: 'file' }, skip: [both, 'test/second.test.ts', theirs] },
  'the suite is a job': { main: theirsMoved, topic: mineMoved, suite: { kind: 'job' }, skip: [both, 'test/second.test.ts', theirs] },
};

it.each(Object.keys(splits))('leaves the mainline its own change, with Node absent from PATH, where %s', async (name) => {
  const { main, topic, shape, suite, skip } = splits[name]!;
  const previous = process.cwd();
  const reads = { [mine]: 'src/mine.ts', [theirs]: 'src/theirs.ts', [both]: 'src/both.ts', 'test/second.test.ts': 'src/both.ts' };
  const tests = Object.keys(reads);
  const root = checkout({
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', ...suite } } }),
    'src/mine.ts': two, 'src/theirs.ts': two, 'src/both.ts': two, 'src/setup.ts': 'export const setup = 1;\n',
    ...Object.fromEntries(Object.entries(reads).map(([test, file]) => [test, `import '../${file.replace('.ts', '.js')}';\n`])),
  });
  try {
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { encoding: 'utf8', stdio: 'pipe' }).trim();
    const write = (files: Side['main'] = {}, message?: string) => {
      for (const [file, text] of Object.entries(files)) if (text === null) rmSync(join(root, file)); else writeFileSync(join(root, file), text);
      if (message !== undefined) { git('add', '-A'); git('commit', '-qm', message); }
    };
    const recorded = git('rev-parse', 'HEAD');
    const journal = shape === 'execution' ? join(root, '.git/journey.bin') : testCoverageFile(root, { suite: 'unit' });
    mkdirSync(dirname(journal), { recursive: true });
    await writeTestCoverage(journal, {
      version: 3, instrumentation: INSTRUMENTATION_ID, commit: recorded,
      tests: tests.map((file) => ({ file, complete: shape !== 'partial', preconditions: [] })),
      modules: [...new Set(Object.values(reads))].map((file) => {
        const readers = tests.filter((test) => reads[test] === file);
        const block = { source: true, kind: 'function' as const };
        return { file, instrumented: true, sourceDigest: digestString(shape === 'stale' ? 'another' : two), blocks: [
          { ...block, ordinal: 0, kind: 'module' as const, name: file, path: 'module', startLine: 1, endLine: 6, digest: digestString(file), testFiles: readers },
          { ...block, ordinal: 1, name: 'first', path: 'first', startLine: 1, endLine: 3, digest: digestString('first'), testFiles: readers.slice(0, 1) },
          { ...block, ordinal: 2, name: 'second', path: 'second', startLine: 4, endLine: 6, digest: digestString('second'), testFiles: readers.slice(-1) },
        ] };
      }),
    });
    git('checkout', '-qB', 'main');
    if (shape === 'merged') {
      git('checkout', '-qb', 'topic');
      write(topic, 'mine');
      git('checkout', '-q', 'main');
    }
    write(main, 'theirs');
    git('update-ref', 'refs/remotes/origin/main', 'main');
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    if (shape === 'merged') {
      git('checkout', '-q', 'topic');
      git('merge', '-q', '--no-edit', 'main');
    } else if (shape !== 'on-main') git('checkout', '-q', ...(shape === 'unrelated' ? ['--orphan'] : ['-b']), 'topic');
    if (shape !== 'merged') write(topic, shape === 'on-main' || shape === 'uncommitted' ? undefined : 'mine');
    const { native, oracle } = commands(root);
    for (const format of ['json', 'plain']) {
      const args = ['select', '--format', format, ...(shape === 'execution' ? ['--execution', journal] : ['--suite', 'unit'])];
      const actual = native(args);
      const expected = oracle(args);
      expect(expected.status, expected.stderr).toBe(0);
      if (format === 'json') expect((JSON.parse(expected.stdout) as { skip: unknown }).skip).toEqual(skip);
      expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
    }
  } finally {
    process.chdir(previous);
    rmSync(root, { recursive: true, force: true });
  }
});
