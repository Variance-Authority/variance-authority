import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWorkspace } from '@variance-authority/help';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { indexOutput } from './index-command.js';
import { selectOutput } from './select-command.js';

/**
 * `variance select --execution` over a change handed in, not read from history.
 *
 * `branch.test.ts` and `other.test.ts` both import `src/decide.ts`; only
 * `branch.test.ts` entered `second`. A patch on a line of `second` skips
 * `other.test.ts`, and the same file named without lines is answered by the
 * import graph, which runs both.
 *
 * `format.ts` has no row and imports the package `left`, which rests on
 * `deep`; only `other.test.ts` imports it. A bump of `deep` in the lockfile is
 * read off the patch's own blobs and walked back through the install.
 *
 * `decide.ts` ran as it loaded in both, so a line charged to its own region
 * reaches every file that imports it. A comment between the two functions is
 * such a line, and the reading of the patch's two texts proves nothing runs
 * differently.
 *
 * The fixture is the set spelling, which is the one every writer of a journey
 * file produces.
 */
describe('selecting from a journey file', () => {
  const cwd = process.cwd();
  let root: string;

  beforeEach(async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-journeys-cache-')));
    root = project();
    process.chdir(root);
    await indexOutput({ cwd: root, noGit: true });
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('skips the test file that never entered the changed function', async () => {
    writeFileSync(join(root, 'change.patch'), patch(6));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('test/other.test.ts\n');
  });

  // A journey reading names the tests it reached and not why; an empty list
  // would say the record never saw them.
  it('lists under json no reasons for a journey reading, which names none', async () => {
    writeFileSync(join(root, 'change.patch'), patch(6));
    const said = await selectOutput({ cwd: root, format: 'json', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    const json = JSON.parse(said.out) as Record<string, unknown>;
    expect(json).toMatchObject({ ground: 'read', skip: ['test/other.test.ts'] });
    expect(json).not.toHaveProperty('selected');
    expect(json).not.toHaveProperty('reasons');
  });

  it('skips every test for a comment above a function, which sits in the region that ran as the module loaded', async () => {
    git('add', '.');
    git('commit', '-qm', 'before');
    writeFileSync(join(root, 'src/decide.ts'), DECIDE.replace('export function second', '/**\n * Buckets a reading.\n */\nexport function second'));
    writeFileSync(join(root, 'change.patch'), git('diff'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('test/branch.test.ts\ntest/other.test.ts\n');
  });

  it('charges the lines as they fall when the patch names no blob to read', async () => {
    const comment = [
      'diff --git a/src/decide.ts b/src/decide.ts', '--- a/src/decide.ts', '+++ b/src/decide.ts',
      '@@ -4,0 +5,3 @@', '+/**', '+ * Buckets a reading.', '+ */', '',
    ].join('\n');
    writeFileSync(join(root, 'change.patch'), comment);
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('');
  });

  it('refuses a journey file with no change given, since it names no commit to diff from', async () => {
    await expect(selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', noGit: true }))
      .rejects.toThrow(/a journey file names no commit/);
  });

  // Beside a readable journey file no suite has to be named: its tests are its own.
  it.each([
    ['is missing', undefined],
    ['is no record', 'not a record'],
  ])('asks which of several suites is meant when the file named %s', async (_, text) => {
    const suites = { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } };
    writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ suites }));
    if (text !== undefined) writeFileSync(join(root, 'other.bin'), text);
    writeFileSync(join(root, 'change.patch'), patch(6));
    const asked = { cwd: root, format: 'plain', diff: 'change.patch', noGit: true } as const;
    expect((await selectOutput({ ...asked, execution: 'journeys.bin' })).out).toBe('test/other.test.ts\n');
    await expect(selectOutput({ ...asked, execution: 'other.bin' }))
      .rejects.toThrow('declares the suites "unit", "e2e", and each records on its own; pass `--suite <name>`');
  });

  it('refuses `--at-distance` of a journey file, which records no imports to count by', async () => {
    writeFileSync(join(root, 'change.patch'), patch(6));
    const asked = { cwd: root, format: 'plain', diff: 'change.patch', noGit: true, atDistance: { from: 0, to: 1 } } as const;
    await expect(selectOutput({ ...asked, execution: 'journeys.bin' })).rejects.toThrow(/a journey file records no imports to count them by/);
  });

  it('refuses a list of paths, which carries no line to select by', async () => {
    writeFileSync(join(root, 'names.txt'), 'src/decide.ts\n');
    await expect(selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'names.txt', noGit: true }))
      .rejects.toThrow(/list of paths.*`variance reach`/su);
  });

  it('refuses a plain unified diff as one, since it names no blob to read the lines from', async () => {
    writeFileSync(join(root, 'plain.patch'), '--- a/src/decide.ts\n+++ b/src/decide.ts\n@@ -1 +1 @@\n-a\n+b\n');
    const refused = selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'plain.patch', noGit: true });
    await expect(refused).rejects.toThrow(/plain unified diff.*Hand in `git diff`/su);
    await expect(refused).rejects.not.toThrow(/list of paths/u);
  });

  it('names a path neither the journey nor the graph knows, and skips every test it does not reach', async () => {
    writeFileSync(join(root, 'change.patch'), added('nowhere.ts'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('test/branch.test.ts\ntest/other.test.ts\n');
    expect(said.err).toContain('nowhere.ts');
  });

  it('traces a package bumped deep in the lockfile to the one test file whose imports reach it', async () => {
    git('add', '.');
    git('commit', '-qm', 'before');
    writeFileSync(join(root, 'yarn.lock'), lockfile('1.1.0'));
    git('commit', '-qam', 'bump');
    writeFileSync(join(root, 'change.patch'), git('diff', 'HEAD~1', 'HEAD'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('test/branch.test.ts\n');
    expect(said.err).toContain('read yarn.lock: unread (its rows, its preconditions, its importers or the install comparison answer for it)');
    expect(said.err).not.toContain('records nothing');
  });

  // A question that publishes reads the index `variance index` wrote and saves
  // what it learned; the trace through the bare package has to survive that.
  it('traces the same bump after a reading of the workspace saved over the index', async () => {
    await readWorkspace(root, { index: sourceIndexPath(root) });
    git('add', '.');
    git('commit', '-qm', 'before');
    writeFileSync(join(root, 'yarn.lock'), lockfile('1.1.0'));
    git('commit', '-qam', 'bump');
    writeFileSync(join(root, 'change.patch'), git('diff', 'HEAD~1', 'HEAD'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('test/branch.test.ts\n');
  });

  it('chooses by imports when the patch changes the lockfile and names no blob to compare', async () => {
    writeFileSync(join(root, 'change.patch'), [
      'diff --git a/yarn.lock b/yarn.lock', '--- a/yarn.lock', '+++ b/yarn.lock', '@@ -1,1 +1,1 @@', '-a', '+b', '',
    ].join('\n'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('test/branch.test.ts\ntest/other.test.ts\n');
    expect(said.err).toContain('no install to compare');
  });

  // The root config is read once per process, so a test that declares one
  // starts from a checkout of its own that holds it from the first read.
  it('runs every test when the patch moves a path every suite rests on', async () => {
    root = await declaring({ before: ['.nvmrc'] });
    writeFileSync(join(root, 'change.patch'), patch(6) + added('.nvmrc'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('');
    expect(said.err).toContain('every suite here rests on .nvmrc');
  });

  it('runs every test when a package the declared setup loads was bumped', async () => {
    root = await declaring({ before: ['vitest.config.ts', 'test/setup.ts'] }, {
      'vitest.config.ts': "export default { test: { setupFiles: ['./test/setup.ts'] } };\n",
      'test/setup.ts': "import left from 'left';\nexport const ready = left;\n",
    });
    git('add', '.');
    git('commit', '-qm', 'before');
    writeFileSync(join(root, 'yarn.lock'), lockfile('1.1.0'));
    git('commit', '-qam', 'bump');
    writeFileSync(join(root, 'change.patch'), git('diff', 'HEAD~1', 'HEAD'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('');
    expect(said.err).toContain('every suite here rests on test/setup.ts');
  });

  it.todo('names the bump that moved the file the suite rests on — needs the chain `beyondReach` returns carried into the whole-run sentence');

  it('runs every test when a manifest that moved changes how the declared setup loads', async () => {
    root = await declaring({ before: ['test/setup.ts'] }, {
      'test/setup.ts': 'export const ready = 1;\n',
      'test/package.json': JSON.stringify({ name: 'fixture-test', type: 'commonjs' }),
    });
    git('add', '.');
    git('commit', '-qm', 'before');
    writeFileSync(join(root, 'test/package.json'), JSON.stringify({ name: 'fixture-test', type: 'module' }));
    writeFileSync(join(root, 'change.patch'), git('diff'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('');
    expect(said.err).toContain('rests on test/setup.ts');
  });

  it('reads the `before` of the suite `--suite` names', async () => {
    root = await declaring({ suites: { unit: { kind: 'unit', before: ['.nvmrc'] }, e2e: { kind: 'e2e' } } });
    writeFileSync(join(root, 'change.patch'), patch(6) + added('.nvmrc'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true, suite: 'unit' });
    expect(said.out).toBe('');
    expect(said.err).toContain('the suite unit rests on .nvmrc');
  });

  // A journey file is not kept per suite, so with none named it may be any
  // suite's, and what any of them rests on is read.
  it('reads the `before` of every suite when several are declared and none is named', async () => {
    root = await declaring({ suites: { unit: { kind: 'unit', before: ['.nvmrc'] }, e2e: { kind: 'e2e' } } });
    writeFileSync(join(root, 'change.patch'), patch(6) + added('.nvmrc'));
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true });
    expect(said.out).toBe('');
    expect(said.err).toContain('every suite here rests on .nvmrc');
  });

  // `src/format.ts` has no module in the journey file, and `test/other.test.ts` imports it.
  const unmeasured = ['diff --git a/src/format.ts b/src/format.ts', '--- a/src/format.ts', '+++ b/src/format.ts',
    '@@ -2,1 +2,1 @@', '-export const format = left;', '+export const format = String(left);', ''].join('\n');

  it('runs the first tests that import a file the journey file did not measure', async () => {
    root = await declaring({ suites: { unit: { kind: 'unit' } } });
    writeFileSync(join(root, 'change.patch'), unmeasured);
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true, suite: 'unit' });
    expect(said.out).toBe('test/branch.test.ts\n');
  });

  it('runs none of them in a suite that declines relations, and names the file declined', async () => {
    root = await declaring({ suites: { unit: { kind: 'unit', relations: false } } });
    writeFileSync(join(root, 'change.patch'), unmeasured);
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true, suite: 'unit' });
    expect(said.out).toBe('test/branch.test.ts\ntest/other.test.ts\n');
    expect(said.err).toContain('the suite declines relations, so 1 changed file its record did not measure keeps no test');
    expect(said.err).toContain('read src/format.ts: unread (no recorded text to read it against)');
  });

  it('runs a job when the lockfile in the patch cannot be compared, since no import reaches a command', async () => {
    root = await declaring({ suites: { build: { kind: 'job' } } });
    writeFileSync(join(root, 'change.patch'), 'diff --git a/yarn.lock b/yarn.lock\n--- a/yarn.lock\n+++ b/yarn.lock\n@@ -1 +1 @@\n-a\n+b\n');
    const said = await selectOutput({ cwd: root, format: 'plain', execution: 'journeys.bin', diff: 'change.patch', noGit: true, suite: 'build' });
    expect(said.out).toBe('');
    expect(said.err).toMatch(/^skipping nothing: yarn.lock changed in this patch .* so the job runs\.$/mu);
  });

  async function declaring(config: unknown, files: Readonly<Record<string, string>> = {}): Promise<string> {
    const at = project();
    writeFileSync(join(at, 'variance.config.json'), JSON.stringify(config));
    for (const [file, text] of Object.entries(files)) writeFileSync(join(at, file), text);
    process.chdir(at);
    await indexOutput({ cwd: at, noGit: true });
    return at;
  }

  function git(...args: string[]): string {
    return execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, encoding: 'utf8' });
  }
});

const DECIDE = [
  'export function first(value: number): string {',
  "  return value > 0 ? 'up' : 'down';",
  '}',
  '',
  'export function second(value: number): string {',
  "  return value > 10 ? 'high' : 'low';",
  '}',
  '',
].join('\n');

function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'va-select-journeys-'));
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'test'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'journeys-fixture', type: 'module' }));
  writeFileSync(join(root, 'src/decide.ts'), DECIDE);
  writeFileSync(join(root, 'src/format.ts'), "import left from 'left';\nexport const format = left;\n");
  writeFileSync(join(root, 'yarn.lock'), lockfile('1.0.0'));
  execFileSync('git', ['init', '-q'], { cwd: root });
  writeFileSync(join(root, 'test/branch.test.ts'), "import { first, second } from '../src/decide';\nfirst(1);\nsecond(20);\n");
  writeFileSync(join(root, 'test/other.test.ts'), "import { first } from '../src/decide';\nimport { format } from '../src/format';\nfirst(1);\n");

  const tests = [
    { id: 'test/branch.test.ts > high', file: 'test/branch.test.ts', name: 'high' },
    { id: 'test/other.test.ts > up', file: 'test/other.test.ts', name: 'up' },
  ];
  const crossings = (...tests: number[]) => tests.map((test) => ({ test, distance: 0 }));
  const region = (name: string, startLine: number, endLine: number, entered: ReturnType<typeof crossings>) =>
    ({ kind: 'function', name, path: name, startLine, endLine, source: true, crossings: entered });
  writeFileSync(join(root, 'journeys.bin'), encodeAsSetExecutionIndex({
    tests,
    modules: [{
      file: 'src/decide.ts',
      blocks: [
        { ...region('', 1, 8, crossings(0, 1)), kind: 'module', loaded: true },
        region('first', 1, 3, crossings(0, 1)),
        region('second', 5, 7, crossings(0)),
      ],
    }],
  }));
  return root;
}

function patch(line: number): string {
  return [
    'diff --git a/src/decide.ts b/src/decide.ts',
    '--- a/src/decide.ts',
    '+++ b/src/decide.ts',
    `@@ -${line},1 +${line},1 @@`,
    "-  return value > 10 ? 'high' : 'low';",
    "+  return value > 11 ? 'high' : 'low';",
    '',
  ].join('\n');
}

function added(file: string): string {
  return [`diff --git a/${file} b/${file}`, 'new file mode 100644', '--- /dev/null', `+++ b/${file}`, '@@ -0,0 +1,1 @@', '+x', ''].join('\n');
}

function lockfile(deep: string): string {
  return [
    '# yarn lockfile v1', '', '',
    'left@^1.0.0:', '  version "1.0.0"', '  resolved "https://registry.yarnpkg.com/left/-/left-1.0.0.tgz#a"',
    '  dependencies:', '    deep "^1.0.0"', '',
    'deep@^1.0.0:', `  version "${deep}"`, `  resolved "https://registry.yarnpkg.com/deep/-/deep-${deep}.tgz#b"`, '',
  ].join('\n');
}
