import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { indexOutput } from './index-command.js';
import { PUSH, cloneOf, git, publishTo, selectedIn, shareConfig } from './mainline-fixture.js';
import { selectOutput } from './select-command.js';
import { npmLock } from './select-install-fixture.js';

/**
 * A checkout whose mainline moved past the record it published: a pull
 * brought commits CI has not recorded yet. Those commits are the mainline's to
 * test, so a test only they reach is left to it, and the checkout runs what its
 * own change reaches, through a file the mainline moved included.
 *
 * Two folders, one test each: `total` (package A) and `other` (package B).
 */

let home: string;
const cwd = process.cwd();

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-mainline-ahead-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const TOTAL = 'export function total(price: number): number {\n  return price * 0.9;\n}\n';
const OTHER = 'export function other(price: number): number {\n  return price + 1;\n}\n';
const TOTAL_TEST = "import { total } from '../src/total';\nit('totals', () => total(1));\n";
const OTHER_TEST = "import { other } from '../src/other';\nit('others', () => other(1));\n";
const PADDED = "import pad from 'left-pad';\nexport function total(price: number): number {\n  return pad(price) * 0.9;\n}\n";

/**
 * The mainline at its published record: both folders committed, pushed, and
 * the record a whole run there made published, in which each test entered its
 * own folder's module and nothing else. `total` replaces its module, and
 * `files` are written beside; so are `entered`, which `total`'s test entered.
 * `preconditions` are the files `total`'s test declared.
 */
async function mainline(
  { total = TOTAL, files = {}, entered = {}, before, preconditions = [] }: {
    total?: string; files?: Readonly<Record<string, string>>; entered?: Readonly<Record<string, string>>; before?: readonly string[]; preconditions?: readonly string[];
  } = {},
): Promise<{ dir: string; origin: string; recorded: string }> {
  const origin = join(home, 'origin.git');
  const dir = join(home, 'ci');
  await git(home, 'init', '--quiet', '--bare', '--initial-branch', 'main', origin);
  await git(home, 'init', '--quiet', '--initial-branch', 'main', dir);
  await git(dir, 'config', 'user.email', 'fixture@example.test');
  await git(dir, 'config', 'user.name', 'Fixture');
  for (const folder of ['src', 'test']) await mkdir(join(dir, folder));
  await writeFile(join(dir, 'src/total.ts'), total);
  for (const [file, source] of Object.entries({ ...files, ...entered })) await writeFile(join(dir, file), source);
  await writeFile(join(dir, 'src/other.ts'), OTHER);
  await writeFile(join(dir, 'test/total.test.ts'), TOTAL_TEST);
  await writeFile(join(dir, 'test/other.test.ts'), OTHER_TEST);
  await writeFile(join(dir, 'variance.config.json'), JSON.stringify({
    suites: { unit: { kind: 'unit', carry: 'share', ...(before === undefined ? {} : { before }) } },
    share: shareConfig(home).share,
  }));
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '--quiet', '-m', 'recorded');
  const recorded = await git(dir, 'rev-parse', 'HEAD');
  await git(dir, 'remote', 'add', 'origin', origin);
  await git(dir, 'push', '--quiet', 'origin', 'main');
  await git(dir, 'fetch', '--quiet', 'origin');

  await writeTestCoverage(testCoverageFile(dir, { suite: 'unit' }), {
    version: 3,
    instrumentation: 'fixture',
    commit: recorded,
    tests: [
      { file: 'test/other.test.ts', complete: true, preconditions: [] },
      { file: 'test/total.test.ts', complete: true, preconditions: preconditions.map((file) => ({ name: file, digest: digestString(file) })) },
    ],
    modules: [
      moduleOf('src/other.ts', 'other', OTHER, 'test/other.test.ts'),
      moduleOf('src/total.ts', 'total', total, 'test/total.test.ts'),
      ...Object.entries(entered).map(([file, source]) => moduleOf(file, file, source, 'test/total.test.ts')),
    ],
  });
  await publishTo(home, dir, recorded, PUSH, 'mainline main');
  return { dir, origin, recorded };
}

/** `file` holding `source`: its module and the function `name` in it, both entered by `test` alone. */
function moduleOf(file: string, name: string, source: string, test: string) {
  return {
    file,
    sourceDigest: digestString(source),
    instrumented: true,
    blocks: [{
      ordinal: 0, kind: 'module' as const, digest: digestString('module'), name: '', path: 'module',
      startLine: 1, endLine: 3, source: true, testFiles: [test],
    }, {
      ordinal: 1, owner: 0, kind: 'function' as const, digest: digestString(name), name, path: name,
      startLine: 1, endLine: 3, source: true, testFiles: [test],
    }],
  };
}

/** A commit on the mainline past its record, pushed and not recorded: each file written with its source. */
async function landed(dir: string, files: Readonly<Record<string, string>>): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), source);
  }
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '--quiet', '-m', `lands ${Object.keys(files).join(', ')}`);
  await git(dir, 'push', '--quiet', 'origin', 'main');
}

/** A clone of the mainline as it is now, on a branch of its own with one commit: `file` rewritten to `source`, or deleted. */
async function branched(origin: string, file: string, source: string | undefined): Promise<string> {
  const clone = await cloneOf(home, origin);
  await git(clone, 'checkout', '--quiet', '-b', 'mine');
  if (source === undefined) await git(clone, 'rm', '--quiet', file);
  else {
    await writeFile(join(clone, file), source);
    await git(clone, 'add', file);
  }
  await git(clone, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-am', `mine ${file}`);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  return clone;
}

describe('`variance select` a commit past the record its mainline published', () => {
  it('leaves a test only the mainline\'s change reaches to the mainline, and says so', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'src/total.ts': TOTAL.replace('0.9', '0.8') });
    const clone = await branched(ci.origin, 'src/other.ts', OTHER.replace('+ 1', '+ 2'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/total.test.ts\n');
    expect(here.err).toContain('1 test file is left to the mainline');
  });

  it.each([
    ['a file it changed', {}, { 'src/total.ts': "import { other } from './other';\nexport function total(price: number): number {\n  return other(price) * 0.9;\n}\n" }],
    ['a file it created where an import already led', { total: "import { rate } from './rate';\nexport function total(price: number): number {\n  return price * rate;\n}\n", files: { 'src/rate.js': 'export const rate = 0.9;\n' } }, { 'src/rate.ts': "import { other } from './other';\nexport const rate = other(1);\n" }],
  ])('runs a test the mainline sent into the checkout\'s change through %s, though its record never entered it', async (_, at, lands) => {
    const ci = await mainline(at);
    await landed(ci.dir, lands);
    const clone = await branched(ci.origin, 'src/other.ts', OTHER.replace('+ 1', '+ 2'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('');
  });

  it('runs a test whose module a mainline flag turns onto a file the checkout changes, though the record never saw that load', async () => {
    // At the record the flag is off: `total` read it and never loaded `x`.
    const ci = await mainline({
      total: "import { enabled } from './flags';\nexport async function total(price: number): Promise<number> {\n  return enabled ? (await import('./x')).x(price) : price * 0.9;\n}\n",
      files: { 'src/flags.ts': 'export const enabled = false;\n', 'src/x.ts': 'export function x(price: number): number {\n  return price * 0.9;\n}\n' },
    });
    // The mainline changes only the flag; `total`, its literal import and `x` stay as they were.
    await landed(ci.dir, { 'src/flags.ts': 'export const enabled = true;\n' });
    const clone = await branched(ci.origin, 'src/x.ts', 'export function x(price: number): number {\n  return price * 0.8;\n}\n');

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/other.test.ts\n');
  });

  it('leaves a test a computed load the mainline moved turns onto the checkout\'s change, which neither the record nor the graph sees', async () => {
    // At the record `total` loads `w`. The mainline moves the name, and the graph follows no computed path.
    const ci = await mainline({
      total: "import { target } from './target';\nexport async function total(price: number): Promise<number> {\n  return (await import(`./${target}`)).run(price);\n}\n",
      files: {
        'src/target.ts': "export const target = 'w';\n",
        'src/w.ts': 'export const run = (price: number) => price;\n',
        'src/x.ts': 'export const run = (price: number) => price;\n',
      },
      entered: { 'src/target.ts': "export const target = 'w';\n" },
    });
    await landed(ci.dir, { 'src/target.ts': "export const target = 'x';\n" });
    const clone = await branched(ci.origin, 'src/x.ts', 'export const run = (price: number) => price * 2;\n');

    const here = await selectedIn(clone);

    // Plain output is what to skip.
    expect(here.out).toContain('test/total.test.ts');
  });

  it.each([
    ['rates.json', "import rates from './rates.json';", 'rates.rate', '{ "rate": 0.9 }\n', '{ "rate": 0.8 }\n'],
    ['total.css', "import './total.css';", '0.9', '.total { color: red; }\n', '.total { color: blue; }\n'],
    ['rates.graphql', "import rates from './rates.graphql';", '0.9', 'query Rates { rate }\n', 'query Rates { rate tax }\n'],
  ])('runs a test whose module imports the %s the checkout changes, though the record never saw that file', async (file, load, factor, before, after) => {
    const ci = await mainline({
      total: `${load}\nexport function total(price: number): number {\n  return price * ${factor};\n}\n`,
      files: { [`src/${file}`]: before },
    });
    await landed(ci.dir, { 'src/unread.ts': 'export const unread = 1;\n' });
    const clone = await branched(ci.origin, `src/${file}`, after);

    const here = await selectedIn(clone);

    // `other` nothing reaches; `total` imports the file the checkout changed.
    expect(here.out).toBe('test/other.test.ts\n');
  });

  it('leaves a test the mainline made import a file the checkout deletes, which no record holds and the compiler refuses', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'src/total.ts': "import { other } from './other';\nexport function total(price: number): number {\n  return other(price) * 0.9;\n}\n" });
    // A deleted file is in no graph at the checkout, and the record never saw `total` enter it.
    const clone = await branched(ci.origin, 'src/other.ts', undefined);

    const here = await selectedIn(clone);

    // `other` is recorded entering the deleted file. Nothing recorded `total` using it, and its import no longer resolves.
    expect(here.out).toBe('test/total.test.ts\n');
  });

  it('runs a test the mainline changed when the checkout renames the module it imports', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'src/total.ts': TOTAL.replace('0.9', '0.8') });
    const clone = await cloneOf(home, ci.origin);
    await git(clone, 'checkout', '--quiet', '-b', 'mine');
    // The test still imports the old path, so it fails here and passes at the merge base.
    await git(clone, 'mv', 'src/total.ts', 'src/sum.ts');
    await git(clone, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-m', 'mine renames total');
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/other.test.ts\n');
  });

  it('runs a test that entered a function both the mainline and the checkout changed', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'src/total.ts': TOTAL.replace('0.9', '0.8') });
    const clone = await branched(ci.origin, 'src/total.ts', TOTAL.replace('0.9', '0.7'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/other.test.ts\n');
  });

  it('skips a test that entered only a file the checkout restored to the record\'s text, which the record ran', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'src/total.ts': TOTAL.replace('0.9', '0.8') });
    // The checkout undoes the mainline's change: every file reads as the record ran it.
    const clone = await branched(ci.origin, 'src/total.ts', TOTAL);

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/other.test.ts\ntest/total.test.ts\n');
  });

  it('places a test by the hops from the nearest change, the mainline\'s included', async () => {
    // `total` imports `a`, `a` imports `b`, `b` imports `c`: the test is one hop from `total` and four from `c`.
    const ci = await mainline({
      total: "import { a } from './a';\nexport function total(price: number): number {\n  return a(price) * 0.9;\n}\n",
      entered: {
        'src/a.ts': "import { b } from './b';\nexport const a = (n: number) => b(n);\n",
        'src/b.ts': "import { c } from './c';\nexport const b = (n: number) => c(n);\n",
        'src/c.ts': 'export const c = (n: number) => n;\n',
      },
    });
    await landed(ci.dir, { 'src/total.ts': "import { a } from './a';\nexport function total(price: number): number {\n  return a(price) * 0.8;\n}\n" });
    const clone = await branched(ci.origin, 'src/c.ts', 'export const c = (n: number) => n + 1;\n');
    process.chdir(clone);
    await indexOutput({ cwd: clone });

    const leg = async (from: number, to: number) =>
      JSON.parse((await selectOutput({ cwd: clone, format: 'json', atDistance: { from, to } })).out);
    const near = await leg(0, 2);
    const far = await leg(3, Number.MAX_SAFE_INTEGER);

    expect(near.skip).not.toContain('test/total.test.ts');
    expect(near.distances).toContainEqual(expect.objectContaining({ test: 'test/total.test.ts', hops: 1, from: 'src/total.ts' }));
    expect(far.skip).toContain('test/total.test.ts');
  });

  it('runs a test the mainline moved off a file the checkout changes', async () => {
    const ci = await mainline();
    // The mainline's test no longer imports `total`; the record, made before, says it entered `total`.
    await landed(ci.dir, { 'test/total.test.ts': "import { other } from '../src/other';\nit('totals', () => other(1));\n" });
    const clone = await branched(ci.origin, 'src/total.ts', TOTAL.replace('0.9', '0.7'));

    const here = await selectedIn(clone);

    // The record says it entered the changed file: the run costs one test, never more.
    expect(here.out).toBe('test/other.test.ts\n');
  });

  it('leaves a test only a package the mainline bumped reaches', async () => {
    const ci = await mainline({ total: PADDED, files: { 'package-lock.json': npmLock('1.3.0') } });
    await landed(ci.dir, { 'package-lock.json': npmLock('1.4.0') });
    const clone = await branched(ci.origin, 'src/other.ts', OTHER.replace('+ 1', '+ 2'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/total.test.ts\n');
  });

  it('leaves a test the mainline added, which no record holds and the checkout does not reach', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'test/added.test.ts': "import { total } from '../src/total';\nit('adds', () => total(2));\n" });
    const clone = await branched(ci.origin, 'src/other.ts', OTHER.replace('+ 1', '+ 2'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/added.test.ts\ntest/total.test.ts\n');
  });

  it('runs only what the checkout reaches when the mainline changed a file the suite rests on before reach', async () => {
    const ci = await mainline({ before: ['test/setup.ts'], files: { 'test/setup.ts': 'export const seed = 1;\n' } });
    await landed(ci.dir, { 'test/setup.ts': 'export const seed = 2;\n' });
    const clone = await branched(ci.origin, 'src/other.ts', OTHER.replace('+ 1', '+ 2'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/total.test.ts\n');
  });

  it('runs the whole suite when the checkout changes a file the suite rests on before reach', async () => {
    const ci = await mainline({ before: ['test/setup.ts'], files: { 'test/setup.ts': 'export const seed = 1;\n' } });
    await landed(ci.dir, { 'src/total.ts': TOTAL.replace('0.9', '0.8') });
    const clone = await branched(ci.origin, 'test/setup.ts', 'export const seed = 2;\n');

    const here = await selectedIn(clone);

    expect(here.out).toBe('');
  });

  it('runs a test whose module imports a package the checkout bumped', async () => {
    const ci = await mainline({ total: PADDED, files: { 'package-lock.json': npmLock('1.3.0') } });
    await landed(ci.dir, { 'src/unread.ts': 'export const unread = 1;\n' });
    const clone = await branched(ci.origin, 'package-lock.json', npmLock('1.4.0'));

    const here = await selectedIn(clone);

    // `other` nothing reaches; `total` imports what the checkout's bump moved.
    expect(here.out).toBe('test/other.test.ts\n');
  });

  // A file no record holds and no import reaches selects nothing, wherever it
  // was added: the two tests below are one position, not a gap of a stale record.
  const SCANNED = "import { readdirSync } from 'node:fs';\nexport async function total(price: number): Promise<number> {\n  return Promise.all(readdirSync('plugins').map((one) => import(`../plugins/${one}`))).then(() => price);\n}\n";
  const PLUGIN = 'export const run = (price: number) => price;\n';

  it('skips a test a directory scan takes onto a file the mainline added past the record, which no record holds', async () => {
    const ci = await mainline({ total: SCANNED });
    await landed(ci.dir, { 'plugins/x.ts': PLUGIN });
    const clone = await branched(ci.origin, 'plugins/x.ts', PLUGIN.replace('price;', 'price * 2;'));

    const here = await selectedIn(clone);

    expect(here.out).toContain('test/total.test.ts');
  });

  it('skips a test a directory scan takes onto a file the checkout added at the record, which no record holds', async () => {
    const ci = await mainline({ total: SCANNED });
    const clone = await cloneOf(home, ci.origin);
    await mkdir(join(clone, 'plugins'));
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
    await writeFile(join(clone, 'plugins/x.ts'), PLUGIN);

    const here = await selectedIn(clone);

    expect(here.out).toContain('test/total.test.ts');
  });

  it('selects as it does without a mainline when the record is at the merge base', async () => {
    const ci = await mainline();
    const clone = await branched(ci.origin, 'src/other.ts', OTHER.replace('+ 1', '+ 2'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/total.test.ts\n');
  });
});

/**
 * The mainline moved `total` past the record, and the checkout changed only
 * Markdown. Where no test reads it the checkout runs none, and where one does
 * it runs that one, as it would for any other file.
 */
describe('`variance select` a checkout that changes only Markdown, past the record its mainline published', () => {
  const README = { 'README.md': '# Prices\n' };
  const NONE = 'test/other.test.ts\ntest/total.test.ts\n';
  const MOVED = { 'src/total.ts': TOTAL.replace('0.9', '0.8') };
  const left = async (clone: string, recorded: string, count: string) =>
    `${count} left to the mainline, whose commits from ${recorded.slice(0, 12)} to ${(await git(clone, 'merge-base', 'HEAD', 'origin/main')).slice(0, 12)}`;

  it('selects no test, and counts the ones it leaves to the mainline and between which commits', async () => {
    const ci = await mainline({ files: README });
    await landed(ci.dir, MOVED);
    const clone = await branched(ci.origin, 'README.md', '# Prices, rounded\n');

    const here = await selectedIn(clone);

    expect(here.out).toBe(NONE);
    expect(here.err).toContain(await left(clone, ci.recorded, '1 test file is'));
    const leg = await selectOutput({ cwd: clone, format: 'json', atDistance: { from: 0, to: 0 } });
    expect(JSON.parse(leg.out)).toMatchObject({ skip: NONE.trim().split('\n'), left: [], because: expect.stringContaining('1 of 2 recorded whole covered no changed line, 1 left to the mainline') });
  });

  it('selects no test when the Markdown is new and no commit holds it', async () => {
    const ci = await mainline();
    await landed(ci.dir, MOVED);
    const clone = await cloneOf(home, ci.origin);
    await git(clone, 'checkout', '--quiet', '-b', 'mine');
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
    await writeFile(join(clone, 'NOTES.md'), '# Notes\n');

    expect((await selectedIn(clone)).out).toBe(NONE);
  });

  it.each([
    ['a file the suite rests on before reach', { before: ['test/setup.ts'], files: { ...README, 'test/setup.ts': 'export const seed = 1;\n' } }, { 'test/setup.ts': 'export const seed = 2;\n' }, '2 test files are'],
    ['a package a test imports', { total: PADDED, files: { ...README, 'package-lock.json': npmLock('1.3.0') } }, { 'package-lock.json': npmLock('1.4.0') }, '1 test file is'],
    ['a lockfile nobody can compare, which reaches no test and is named', { total: PADDED, files: { ...README, 'package-lock.json': npmLock('1.3.0') } }, { 'package-lock.json': '{' }, undefined],
  ])('selects no test when the mainline moved %s', async (_what, recorded, moved, count) => {
    const ci = await mainline(recorded);
    await landed(ci.dir, moved);
    const clone = await branched(ci.origin, 'README.md', '# Prices, rounded\n');

    const here = await selectedIn(clone);

    expect(here.out).toBe(NONE);
    if (count !== undefined) return expect(here.err).toContain(await left(clone, ci.recorded, count));
    expect(here.err).toMatch(/package-lock\.json[^\n]*, and only the mainline's commits moved the install, so it selects no test here/);
    expect(here.err).not.toContain('left to the mainline');
  });

  it('leaves a test the mainline added to the mainline too, and counts none, since it may be another suite\'s', async () => {
    const ci = await mainline({ files: README });
    await landed(ci.dir, { 'test/added.test.ts': "import { total } from '../src/total';\nit('adds', () => total(2));\n" });
    const clone = await branched(ci.origin, 'README.md', '# Prices, rounded\n');

    const here = await selectedIn(clone);

    expect(here.out).toBe(`test/added.test.ts\n${NONE}`);
    expect(here.err).toContain('a test file the mainline added from');
    expect((await selectOutput({ cwd: clone, format: 'explain' })).out).toContain('a test file the record does not hold runs only when it changed or imports a changed file, unless the mainline added it');
    expect(here.err).not.toMatch(/\d+ test files? (is|are) left to the mainline|\d+ left to the mainline/);
  });

  it('runs no test the checkout\'s change does not reach when it changes a code file beside the Markdown', async () => {
    const ci = await mainline({ files: { ...README, 'src/unread.ts': 'export const unread = 1;\n' } });
    await landed(ci.dir, MOVED);
    const clone = await branched(ci.origin, 'README.md', '# Prices, rounded\n');
    await writeFile(join(clone, 'src/unread.ts'), 'export const unread = 2;\n');

    const here = await selectedIn(clone);

    expect(here.out).toBe(NONE);
  });

  it.each([
    ['the record holds', { entered: { 'src/notes.md': '# Notes\n' } }],
    ['a module imports', { total: `import './notes.md';\n${TOTAL}`, files: { 'src/notes.md': '# Notes\n' } }],
    ['a test declares as a precondition', { files: { 'src/notes.md': '# Notes\n' }, preconditions: ['src/notes.md'] }],
    ['the suite declares in `before`', { files: { 'src/notes.md': '# Notes\n' }, before: ['src/notes.md'] }],
    ['a module imports, and the mainline moved a lockfile nobody can compare', { total: `import './notes.md';\n${PADDED}`, files: { 'src/notes.md': '# Notes\n', 'package-lock.json': npmLock('1.3.0') } }, { 'package-lock.json': '{' }],
  ])('runs what reaches the Markdown when it is Markdown %s', async (why, recorded, moved = {}) => {
    const ci = await mainline(recorded);
    // The mainline reaches `other`, which the Markdown does not: only the mainline's commits charge it, so it is left.
    await landed(ci.dir, { 'src/other.ts': OTHER.replace('+ 1', '+ 2'), ...moved });
    const clone = await branched(ci.origin, 'src/notes.md', '# Notes, longer\n');

    const here = await selectedIn(clone);

    // `before` is every test's precondition, so a change to it runs them all.
    expect(here.out).toBe(why === 'the suite declares in `before`' ? '' : 'test/other.test.ts\n');
  });

  it('leaves a test the mainline made import Markdown the checkout deletes, which no record holds', async () => {
    const ci = await mainline({ files: { 'src/notes.md': '# Notes\n' } });
    await landed(ci.dir, { 'src/total.ts': `import './notes.md';\n${TOTAL}` });
    const clone = await branched(ci.origin, 'src/notes.md', undefined);

    expect((await selectedIn(clone)).out).toBe(NONE);
  });

  it('runs what the mainline\'s commits reach at the mainline itself, which nobody else will run', async () => {
    const ci = await mainline({ files: README });
    await landed(ci.dir, { ...MOVED, 'README.md': '# Prices, rounded\n' });
    const clone = await cloneOf(home, ci.origin);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));

    const here = await selectedIn(clone);

    expect(here.out).toBe('test/other.test.ts\n');
  });
});
