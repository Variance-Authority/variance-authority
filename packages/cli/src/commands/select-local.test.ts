import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { kept, selectedLines } from '@variance-authority/sense/suites';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { OperatorError } from '../exit.js';
import { parseArgs } from '../parse.js';
import { indexOutput } from './index-command.js';
import { selectOutput, selectSuite } from './select-command.js';
import type { SuiteRequest } from './select-suite.js';

// A workstation's selection brings the index up to the checkout; CI's does not.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * `variance select --local` over a checkout of two packages, each a module and
 * the test that imports it, for each reason the record cannot narrow. Without
 * `--local` each reason runs every test file, as the gate does; with it, the
 * selection runs only the changed files' importers, names what it could not
 * answer, and skips the rest. A change to what the suite rests on runs the
 * whole suite either way: that is declared, not a doubt.
 */

const A = 'packages/a/test/a.test.ts';
const B = 'packages/b/test/b.test.ts';
const HEALTH = 'packages/b/checks/health.ts';
const A_SOURCE = 'export const a = 1;\n';

it('reads `--local` off the command line, and nothing without it', () => {
  expect(parseArgs(['select', '--local'])).toMatchObject({ command: 'select', local: true });
  expect(parseArgs(['select'])).not.toHaveProperty('local');
});

describe('a selection that cannot narrow, asked `--local`', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-local-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  /** Asked with and without `--local`, after `change` and an index of the checkout. */
  async function both(root: string, change: () => void, asked: Omit<SuiteRequest, 'root'> = {}) {
    change();
    process.chdir(root);
    await indexOutput({ cwd: root });
    const local = await selectSuite({ root, ...asked, local: true });
    const gate = await selectSuite({ root, ...asked });
    return { local, gate };
  }

  const editA = (root: string) => () => write(root, 'packages/a/src/a.ts', 'export const a = 2;\n');

  it('falls to the importers when there is no journal', async () => {
    const { root } = checkout();
    const { local, gate } = await both(root, editA(root));

    expect(gate.reading.widened).toContain('no execution journal');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: [B] });
    expect([...(local.left ?? [])]).toEqual([B]);
  });

  it('runs no test file the seam discovers that neither the index nor the record holds', async () => {
    const { root } = checkout();
    const { local, gate } = await both(root, editA(root));
    const unseen = 'packages/c/test/c.test.ts';

    expect(kept(gate, [A, B, unseen])).toEqual([A, B, unseen]);
    expect(kept(local, [A, B, unseen])).toEqual([A]);
    expect(local.reading.only).toEqual(['packages/a/src/a.ts', A]);
  });

  it('leaves a test that mocks the change, whose own code it does not run', async () => {
    const mocks = 'packages/b/test/mocks.test.ts';
    const { root } = checkout({ [mocks]: "import { a } from '../../a/src/a';\nvi.mock('../../a/src/a', () => ({ a: 3 }));\nexport const seen = a;\n" });
    const { local } = await both(root, editA(root));

    expect(kept(local, [A, B, mocks])).toEqual([A]);
  });

  it('runs a changed test file that nothing imports, as its own evidence', async () => {
    const { root } = checkout();
    const { local } = await both(root, () => write(root, B, "import { b } from '../src/b';\nexport const seen = b + 1;\n"));

    expect(kept(local, [A, B])).toEqual([B]);
  });

  it('runs a test file the runner names that imports a change, whatever its name says and though no record holds it', async () => {
    const { root } = checkout({ [HEALTH]: "import { b } from '../src/b';\nexport const seen = b;\n" });
    const { local } = await both(root, () => write(root, 'packages/b/src/b.ts', 'export const b = 2;\n'));

    expect(kept(local, [A, B, HEALTH])).toEqual([B, HEALTH]);
  });

  it('says on the seam why the record could not narrow', async () => {
    const { root } = checkout();
    const { local } = await both(root, editA(root));

    expect(selectedLines(local, [A, B]).join('\n')).toContain('no execution journal');
  });

  it('reads the change from the merge base with the mainline when the edit is committed and the tree clean', async () => {
    const { root } = checkout();
    const git = (args: readonly string[]) => execFileSync('git', args, { cwd: root });
    git(['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main']);
    const { local } = await both(root, () => {
      editA(root)();
      git(['commit', '--quiet', '-am', 'the edit, committed']);
    });

    expect([...local.skip]).toEqual([B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: [B] });
  });

  it('reads the patch handed in as the change', async () => {
    const { root } = checkout();
    editA(root)();
    const change = execFileSync('git', ['diff'], { cwd: root, encoding: 'utf8' });
    execFileSync('git', ['checkout', '--quiet', '--', '.'], { cwd: root });
    const { local } = await both(root, () => undefined, { change });

    expect([...local.skip]).toEqual([B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: [B] });
  });

  it('falls to the importers when the record holds no coverage', async () => {
    const { root } = checkout();
    uncovered(root);
    const { local, gate } = await both(root, editA(root));

    expect(gate.reading.widened).toContain('holds no coverage');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers' });
  });

  it('falls to the importers of what changed since HEAD when the diff from the record cannot be read', async () => {
    const { root } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot('f'.repeat(40), true));
    const { local, gate } = await both(root, editA(root));

    expect(gate.reading.widened).toContain('cannot read what changed');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers' });
  });

  it('selects nothing for a lockfile it cannot compare, or for the manifest that moved with it, and names them', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head, true));
    const { local, gate } = await both(root, () => {
      write(root, 'package-lock.json', JSON.stringify({ name: 'fixture', lockfileVersion: 3, packages: { '': { name: 'fixture' } } }));
      write(root, 'packages/a/package.json', JSON.stringify({ name: 'a', dependencies: { 'left-pad': '^1.0.0' } }));
    });

    expect(gate.reading.ground).toBe('no-install');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([A, B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: [A, B] });
    expect(local.reading.notes.join('\n')).toMatch(/source index does not hold.*package-lock\.json/);
  });

  it('hands a local budget the same importers when it cannot compare the install', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head, true));
    write(root, 'package-lock.json', JSON.stringify({ name: 'fixture', lockfileVersion: 3, packages: { '': { name: 'fixture' } } }));
    editA(root)();
    process.chdir(root);
    await indexOutput({ cwd: root });
    const reading = join(root, 'local.json');
    const request = { root, local: true, budget: 1 };
    const fresh = await selectSuite({ ...request, hand: reading });
    expect(fresh.reading.ground).toBe('no-install');
    expect([...fresh.skip]).toEqual([B]);
    const replay = await selectSuite({ ...request, reading });
    expect(replay.skip).toEqual(fresh.skip);
    expect(replay.only).toEqual(fresh.only);
    expect(replay.reading.fell).toEqual(fresh.reading.fell);
    expect((await selectSuite({ root, reading })).skip.size).toBe(0);
  });

  it('selects nothing for a lockfile no manifest moved with, and names it', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head, true));
    const { local, gate } = await both(root, () => {
      write(root, 'package-lock.json', JSON.stringify({ name: 'fixture', lockfileVersion: 3, packages: { '': { name: 'fixture' } } }));
    });

    expect(gate.reading.ground).toBe('no-install');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([A, B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: [A, B] });
    expect(local.reading.notes.join('\n')).toMatch(/source index does not hold.*package-lock\.json/);
  });

  it('selects nothing for a file the index does not hold, in a single-package repository, and names it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'va-select-local-solo-'));
    const git = (args: readonly string[]) => execFileSync('git', args, { cwd: root });
    git(['init', '--quiet', '--initial-branch', 'main']);
    git(['config', 'user.email', 'fixture@example.test']);
    git(['config', 'user.name', 'Fixture']);
    write(root, 'package.json', JSON.stringify({ name: 'solo' }));
    write(root, 'src/s.ts', 'export const s = 1;\n');
    write(root, 'test/s.test.ts', "import { s } from '../src/s';\nexport const seen = s;\n");
    write(root, 'test/t.test.ts', 'export const seen = 1;\n');
    git(['add', '-A']);
    git(['commit', '--quiet', '-m', 'one package']);
    const { local } = await both(root, () => write(root, 'fixtures/data.json', '{"answer":42}\n'));

    expect([...local.skip]).toEqual(['test/s.test.ts', 'test/t.test.ts']);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: ['test/s.test.ts', 'test/t.test.ts'] });
    expect(local.reading.notes.join('\n')).toMatch(/source index does not hold.*fixtures\/data\.json/);
  });

  it('refuses when it cannot read what changed from any base, so the command exits non-zero', async () => {
    const { root } = checkout();
    process.chdir(root);
    await indexOutput({ cwd: root });
    rmSync(join(root, '.git'), { recursive: true, force: true });
    editA(root)();

    await expect(selectSuite({ root, local: true })).rejects.toThrow(OperatorError);
    await expect(selectOutput({ cwd: root, format: 'json', local: true })).rejects.toThrow('could not read what changed');
  });

  it('refuses an explicit `--since` it cannot read, rather than reading the change from elsewhere', async () => {
    const { root } = checkout();
    editA(root)();
    process.chdir(root);
    await indexOutput({ cwd: root });

    await expect(selectSuite({ root, since: 'no-such-ref', local: true })).rejects.toThrow('--since no-such-ref');
    await expect(selectSuite({ root, execution: join(root, 'journey.json'), since: 'no-such-ref', local: true })).rejects.toThrow('--since no-such-ref');
  });

  it('runs the whole suite for a change to a file the suite rests on, as the gate does', async () => {
    const { root, head } = checkout({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', before: ['packages/a/setup.ts'] } } }) });
    await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), snapshot(head, true));
    const { local, gate } = await both(root, () => write(root, 'packages/a/setup.ts', 'export const ready = 2;\n'), { suite: 'unit' });

    expect(gate.reading.ground).toBe('before');
    expect([...gate.skip]).toEqual([]);
    expect(local.reading.ground).toBe('before');
    expect([...local.skip]).toEqual([]);
    expect(local.reading.fell).toBeUndefined();
    // The change goes with the whole reading, so a budget can take the test files it edited; the gate's carries none.
    expect(local.changed).toEqual(['packages/a/setup.ts']);
    expect(gate.changed).toBeUndefined();
  });

  it('runs the whole suite for a change to a file the suite rests on when there is no journal', async () => {
    const { root } = checkout({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', before: ['packages/a/setup.ts'] } } }) });
    const { local } = await both(root, () => write(root, 'packages/a/setup.ts', 'export const ready = 2;\n'), { suite: 'unit' });

    expect(local.reading.ground).toBe('before');
    expect(local.reading.widened).toContain('packages/a/setup.ts');
    expect([...local.skip]).toEqual([]);
    expect(local.reading.fell).toBeUndefined();
    const reading = join(root, 'local.json');
    await selectSuite({ root, suite: 'unit', local: true, hand: reading });
    expect((await selectSuite({ root, reading, local: true })).changed).toEqual(local.changed);
    expect(local.changed).toEqual(['packages/a/setup.ts']);
  });

  it('runs no whole suite for a file the suite rests on that its `ignore` matches, as the gate does not', async () => {
    const unit = { kind: 'unit', before: ['packages/a/setup.ts'], ignore: ['packages/a/setup.ts'] };
    const { root } = checkout({ 'variance.config.json': JSON.stringify({ suites: { unit } }) });
    const { local } = await both(root, () => write(root, 'packages/a/setup.ts', 'export const ready = 2;\n'), { suite: 'unit' });

    expect(local.reading.ground).not.toBe('before');
    expect([...local.skip]).toEqual([A, B]);
  });

  it('runs the whole suite when a journey file reads a change to what the suite rests on', async () => {
    const { root } = checkout({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', before: ['packages/a/setup.ts'] } } }) });
    const asked = { execution: join(root, 'journey.json'), since: 'HEAD', suite: 'unit' };
    const { local, gate } = await both(root, () => write(root, 'packages/a/setup.ts', 'export const ready = 2;\n'), asked);

    expect(gate.reading.ground).toBe('before');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([]);
    expect(local.reading.fell).toBeUndefined();
  });

  it('leaves a test file the record holds whose name does not say test', async () => {
    const { root } = checkout({ [HEALTH]: "import { b } from '../src/b';\nexport const seen = b;\n" });
    await writeTestCoverage(testCoverageFile(root), snapshot('f'.repeat(40), true, [HEALTH]));
    const { local } = await both(root, editA(root));

    expect([...local.skip]).toEqual([HEALTH, B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers', left: [HEALTH, B] });
  });

  it('falls to the importers when the record holds no test whole', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head, false));
    const { local, gate } = await both(root, editA(root));

    expect(gate.reading.widened).toContain('no whole observation');
    expect([...gate.skip]).toEqual([]);
    expect([...local.skip]).toEqual([B]);
    expect(local.reading.fell).toMatchObject({ rung: 'importers' });
  });

  it('names the rung and the tests it left, which stay on the skip list so the landing keeps their stands', async () => {
    const { root } = checkout();
    editA(root)();
    process.chdir(root);
    await indexOutput({ cwd: root });

    const plain = await selectOutput({ cwd: root, format: 'plain', local: true });
    const json = JSON.parse((await selectOutput({ cwd: root, format: 'json', local: true })).out) as Record<string, unknown>;

    expect(plain.out).toBe(`${B}\n`);
    expect(plain.err).toContain('so `--local` selected the test files that import the changed files, by the source index: 1 of 2 test files');
    expect(plain.err).toContain(`1 test file is left for a run without \`--local\`, and keeps its stand: ${B}`);
    expect(json).toMatchObject({ ground: 'no-journal', skip: [B], fell: { rung: 'importers', left: [B] } });
  });

  it.each([
    ['no journal', 'no execution journal', async (_root: string, _head: string) => {}],
    ['no coverage', 'holds no coverage', async (root: string) => uncovered(root)],
    ['nothing recorded whole', 'no whole observation', async (root: string, head: string) => writeTestCoverage(testCoverageFile(root), snapshot(head, false))],
    ['no diff from the record', 'cannot read what changed', async (root: string) => writeTestCoverage(testCoverageFile(root), snapshot('f'.repeat(40), true))],
  ])('on %s, prints no `widened`, skips every test file no import reaches, and names the doubt first', async (_name, doubt, record) => {
    const { root, head } = checkout();
    await record(root, head);
    editA(root)();
    process.chdir(root);
    await indexOutput({ cwd: root });

    const { out, err } = await selectOutput({ cwd: root, format: 'json', local: true });
    const json = JSON.parse(out) as Record<string, unknown>;

    expect(json).not.toHaveProperty('widened');
    expect(json).toMatchObject({ skip: [B] });
    expect(err.split('\n')[0]).toContain(doubt);
  });

  it('on an install it cannot compare, prints no `widened`, and names the doubt first', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head, true));
    write(root, 'package-lock.json', JSON.stringify({ name: 'fixture', lockfileVersion: 3, packages: { '': { name: 'fixture' } } }));
    editA(root)();
    process.chdir(root);
    await indexOutput({ cwd: root });

    const { out, err } = await selectOutput({ cwd: root, format: 'json', local: true });
    const json = JSON.parse(out) as Record<string, unknown>;

    expect(json).not.toHaveProperty('widened');
    expect(json).toMatchObject({ ground: 'no-install', skip: [B] });
    expect(err.split('\n')[0]).toMatch(/lockfile|install|package-lock/);
  });

  it('runs a leg over what the rung selected, which it does not cut by hops', async () => {
    const { root } = checkout();
    editA(root)();
    process.chdir(root);
    await indexOutput({ cwd: root });

    const { err } = await selectOutput({ cwd: root, format: 'plain', local: true, atDistance: { from: 0, to: 1 } });

    expect(err).toContain('runs every test file `--local` selected: hops are counted only on a record that narrowed');
    expect(err).not.toContain('nothing was narrowed');
  });
});

/** A checkout of two packages at a commit, with `extra` beside them. */
function checkout(extra: Readonly<Record<string, string>> = {}): { root: string; head: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-select-local-'));
  const git = (args: readonly string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'fixture', private: true, workspaces: ['packages/*'] }),
    'packages/a/package.json': JSON.stringify({ name: 'a' }),
    'packages/a/src/a.ts': A_SOURCE,
    'packages/a/setup.ts': 'export const ready = 1;\n',
    [A]: "import { a } from '../src/a';\nexport const seen = a;\n",
    'packages/b/package.json': JSON.stringify({ name: 'b' }),
    'packages/b/src/b.ts': 'export const b = 1;\n',
    [B]: "import { b } from '../src/b';\nexport const seen = b;\n",
    ...extra,
  };
  for (const [file, text] of Object.entries(files)) write(root, file, text);
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the text these line numbers are coordinates in']);
  return { root, head: git(['rev-parse', 'HEAD']) };
}

function write(root: string, file: string, text: string): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

/** A record of the cases of both tests and no coverage, as a run that instrumented nothing writes it. */
function uncovered(root: string): void {
  const file = testCoverageFile(root);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, recordOfCases({
    index: encodeExecutionIndex({
      tests: [{ id: `${A} > one`, file: A, name: 'one', stopped: false }],
      modules: [{
        file: 'packages/a/src/a.ts',
        blocks: [{ kind: 'function', name: 'a', path: 'a', startLine: 1, endLine: 1, source: true, crossings: [{ test: 0, distance: 0 }] }],
      }],
    }),
  }));
}

/** Both tests and `more`, `complete` or not, and the module of `a` entered by its own. */
function snapshot(commit: string, complete: boolean, more: readonly string[] = []): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture',
    commit,
    tests: [
      { file: A, complete, preconditions: [] },
      { file: B, complete, preconditions: [] },
      ...more.map((file) => ({ file, complete, preconditions: [] })),
    ],
    modules: [
      {
        file: 'packages/a/src/a.ts',
        sourceDigest: digestString(A_SOURCE),
        instrumented: true,
        blocks: [
          { ordinal: 0, kind: 'module', digest: digestString('module'), name: 'a.ts', path: 'module', startLine: 1, endLine: 1, source: true, testFiles: [A] },
        ],
      },
    ],
  };
}
