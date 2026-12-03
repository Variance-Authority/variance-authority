import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { instrumentationId } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex, landCases, sourceCut, testCoverageFile, withCaseSections, writeTestCoverage } from '@variance-authority/sense/test-selection';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

/** `variance proves`, through the command a person types, over a recorded test and a command that runs it. */

const cwd = process.cwd();

/** The command a test runs in place of a test runner that records. */
const RECORDER = fileURLToPath(new URL('./proves-recorder.fixture.mjs', import.meta.url));
const requireSense = createRequire(import.meta.url);

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-proves-cache-')));
  // The recorder is a process of its own, and loads the build of the packages this one does.
  vi.stubEnv('PROVES_SENSE_INSTRUMENT', pathToFileURL(requireSense.resolve('@variance-authority/sense/instrument')).href);
  vi.stubEnv('PROVES_SENSE_TEST_SELECTION', pathToFileURL(requireSense.resolve('@variance-authority/sense/test-selection')).href);
  vi.stubEnv('PROVES_REGIONS', JSON.stringify(Object.fromEntries(Object.entries(ENTERED).map(([file, entered]) => [file, Object.keys(entered)]))));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

/**
 * A command that runs `check` and records how it went as the test `name`
 * (declared in `file` when that is not the check): what a runner under
 * `variance` does. `exit` is the command's own exit code, and `once` a marker
 * file that has it record only the first time it runs.
 */
function records(name: string, check: string, { file, exit, once, args = [] }: { file?: string; exit?: number; once?: string; args?: readonly string[] } = {}): string[] {
  return [process.execPath, RECORDER, '--name', name, ...(file === undefined ? [] : ['--file', file]), ...(exit === undefined ? [] : ['--exit', String(exit)]), ...(once === undefined ? [] : ['--once', once]), check, ...args];
}

const MANY = Array.from({ length: 21 }, (_, at) => `f${String(at).padStart(2, '0')}`);

const SOURCES: Record<string, string> = {
  'src/total.mjs': 'export function total(a, b) {\n  return a + b;\n}\n',
  'src/log.mjs': 'export const log = (line) => {\n  globalThis.lines = [...(globalThis.lines ?? []), line];\n};\n',
  'src/ready.mjs': 'export function ready() {\n  return true;\n}\n',
  // The test: it logs, and asserts only the total.
  'test/total.check.mjs':
    "import { log } from '../src/log.mjs';\nimport { total } from '../src/total.mjs';\nlog('adding');\nif (total(2, 3) !== 5) process.exit(1);\n",
  'test/broken.check.mjs': 'process.exit(1);\n',
  // A test that waits on `ready`: emptied, it never returns true.
  'test/wait.check.mjs': "import { ready } from '../src/ready.mjs';\nwhile (!ready()) {}\n",
  // A test that reads `ready` on its first run, and on every later one stalls before it reads anything.
  'test/stall.check.mjs':
    "import { existsSync, writeFileSync } from 'node:fs';\nif (existsSync(process.argv[2])) setInterval(() => {}, 1000);\nelse {\n  writeFileSync(process.argv[2], '');\n  await import('../src/ready.mjs');\n}\n",
  // One more function than one ask breaks, each on its own line, and a test that calls them all.
  'src/many.mjs': MANY.map((name) => `export function ${name}() { return 0; }\n`).join(''),
  'test/many.check.mjs': `import * as many from '../src/many.mjs';\n${MANY.map((name) => `many.${name}();\n`).join('')}`,
  // A branch the test enters and does not assert, and a continuation it does.
  'src/sign.mjs': 'export function sign(n) {\n  if (n < 0) {\n    return -1;\n  }\n  return 1;\n}\n',
  'test/sign.check.mjs': "import { sign } from '../src/sign.mjs';\nsign(-2);\nif (sign(5) !== 1) process.exit(1);\n",
  // Two callbacks the walk names alike: the test reads what the first returns, and only how many the second does.
  'src/both.mjs': 'export function both(xs) {\n  const up = xs.map((x) => x + 1);\n  const down = xs.map((x) => x - 1);\n  return up[0] + down.length;\n}\n',
  'test/both.check.mjs': "import { both } from '../src/both.mjs';\nif (both([1]) !== 3) process.exit(1);\n",
  // Two callbacks the walk names alike, the first of which the test reaches on its first run only.
  'src/pair.mjs': 'export function pair(xs, again) {\n  const up = again ? [] : xs.map((x) => x + 1);\n  const down = xs.map((x) => x - 1);\n  return down.length + up.length;\n}\n',
  'test/pair.check.mjs':
    "import { existsSync, writeFileSync } from 'node:fs';\nimport { pair } from '../src/pair.mjs';\nconst again = existsSync(process.argv[2]);\nwriteFileSync(process.argv[2], '');\nif (pair([1], again) < 1) process.exit(1);\n",
  // A function with nothing in it to break.
  'src/noop.mjs': 'export function noop() {}\n',
  'test/noop.check.mjs': "import { noop } from '../src/noop.mjs';\nnoop();\n",
  // Two callbacks alike in name and in what they hold, in one statement.
  'src/twin.mjs': 'export function twin(xs) {\n  return xs.map((x) => x + 1)[0] + xs.map((x) => x + 1)[0];\n}\n',
  'test/twin.check.mjs': "import { twin } from '../src/twin.mjs';\nif (twin([1]) !== 4) process.exit(1);\n",
  // Two callbacks the walk names alike, one of them already the form the other is broken to.
  'src/mirror.mjs': 'export function mirror(xs) {\n  const a = xs.map((x) => (undefined));\n  const b = xs.map((x) => x + 1);\n  return a.length + b.length;\n}\n',
  'test/mirror.check.mjs': "import { mirror } from '../src/mirror.mjs';\nif (mirror([1]) !== 2) process.exit(1);\n",
};

/** The tests that entered each region, by the region's name and path as the walk cuts the file. */
const ENTERED: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>> = {
  'src/both.mjs': { 'both entry': [5], 'both/map.arg0 entry': [5] },
  'src/log.mjs': { 'log entry': [0] },
  'src/noop.mjs': { 'noop entry': [7] },
  'src/mirror.mjs': { 'mirror entry': [10], 'mirror/map.arg0 entry': [10] },
  'src/pair.mjs': { 'pair entry': [9], 'pair/map.arg0 entry': [9] },
  'src/twin.mjs': { 'twin entry': [8], 'twin/map.arg0 entry': [8] },
  'src/many.mjs': Object.fromEntries(MANY.map((name) => [`${name} entry`, [3]])),
  'src/ready.mjs': { 'ready entry': [2, 6] },
  'src/sign.mjs': { 'sign entry': [4], 'sign if#0/then': [4], 'sign if#0/after': [4] },
  'src/total.mjs': { 'total entry': [0, 1] },
};

describe('variance proves', () => {
  it('names the regions the test survived broken, and the ones it noticed, leaving the checkout and the record as they were', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n')).toEqual([
      'test/total.check.mjs  adds',
      '',
      'Survived, the test passed with the region broken:',
      '  src/log.mjs:1-3  function log  returns nothing',
      '',
      'Noticed, the test failed with the region broken:',
      '  src/total.mjs:1-3  function total  returns nothing',
      '',
      'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.',
      '',
    ]);
    expect(snapshot(root)).toEqual(before);
  });

  it('asked for a source file, names for each region how many of the file\'s tests noticed its break, in one run per region', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/log.mjs', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
      'src/log.mjs  1 test, 1 region, 1 run in N s',
      '',
      '  src/log.mjs:1-3  function log  returns nothing  0/1 noticed; survived: adds',
      '',
      'A survivor is an assertion that does not read the region or reads it and accepts what its break gives, or a break that changes nothing the test can observe, such as code its break is equivalent to: this run cannot tell which.',
      '',
    ]);
    expect(snapshot(root)).toEqual(before);
  });

  it('refuses a source file when the unbroken command leaves no record of how the tests ended, instead of running a break', async () => {
    const root = await recorded();
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--source', 'src/log.mjs', '--', 'true']);

    expect([answered.code, answered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('no test of test/total.check.mjs ends with nothing broken')]);
    expect(snapshot(root)).toEqual(before);
  });

  it('refuses --name together with --source, which ask one test and every test', async () => {
    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--source', 'src/log.mjs', '--', 'true']);

    expect([answered.code, answered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('--name or --source')]);
  });

  it('breaks a region where it stands now, in a file edited since the recording', async () => {
    const root = await recorded();
    writeFileSync(join(root, 'src/total.mjs'), `// written since\n\n${SOURCES['src/total.mjs']}`);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Noticed, the test failed with the region broken:\n  src/total.mjs:3-5  function total  returns nothing\n');
  });

  it('leaves unbroken a region whose source changed since the recording, which the record says nothing about', async () => {
    const root = await recorded();
    writeFileSync(join(root, 'src/total.mjs'), SOURCES['src/total.mjs']!.replace('a + b', 'b + a'));

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Noticed');
    expect(answered.out).toContain('Not broken:\n  src/total.mjs:1-3  function total  its source changed since the recording, so the record says nothing about it as it is now\n');
  });

  it('skips a branch and a continuation the test entered, and names the branch it does not assert', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/sign.check.mjs', '--name', 'signs', '--', ...records('signs', 'test/sign.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Survived, the test passed with the region broken:\n  src/sign.mjs:2-4');
    expect(answered.out).toMatch(/Noticed, the test failed with the region broken:\n {2}src\/sign\.mjs:1-6 [^\n]*returns nothing\n {2}src\/sign\.mjs:5 [^\n]*skipped\n/);
  });

  it('tells apart two regions the walk names alike by what each holds', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/both.check.mjs', '--name', 'maps both', '--', ...records('maps both', 'test/both.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toMatch(/Survived, the test passed with the region broken:\n {2}src\/both\.mjs:3 [^\n]*returns nothing\n\n/);
    expect(answered.out).toMatch(/Noticed, the test failed with the region broken:\n(?: {2}[^\n]*\n)*? {2}src\/both\.mjs:2 [^\n]*returns nothing\n/);
    expect(answered.out).not.toContain('Not broken');
  });

  it('stops a break the test is still running at its deadline, and names it hung', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/wait.check.mjs', '--name', 'waits', '--', ...records('waits', 'test/wait.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').slice(0, 5)).toEqual([
      'test/wait.check.mjs  waits',
      '',
      'Hung, the test was still running at its deadline with the region broken, and was stopped:',
      '  src/ready.mjs:1-3  function ready  returns nothing',
      '',
    ]);
  });

  it('names a break still running at its deadline that read no broken file as not broken, not hung', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-stall-')), 'ran');

    const answered = await run(['proves', '--file', 'test/stall.check.mjs', '--name', 'stalls', '--', ...records('stalls', 'test/stall.check.mjs', { args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Hung');
    expect(answered.out).toContain('Not broken:\n  src/ready.mjs:1-3  function ready  no process the command started read the file, so the break was not run\n');
  });

  it('names a break whose run enters only the other of two regions the walk names alike as not reached, not as a survivor', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-pair-')), 'ran');

    const answered = await run(['proves', '--file', 'test/pair.check.mjs', '--name', 'pairs', '--', ...records('pairs', 'test/pair.check.mjs', { args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toMatch(/Not reached, [^\n]*\n {2}src\/pair\.mjs:2 [^\n]*returns nothing\n/);
    expect(answered.out).not.toMatch(/Survived[^\n]*\n(?: {2}[^\n]*\n)*? {2}src\/pair\.mjs:2 /);
  });

  it('leaves unbroken a region whose break is the form a callback the walk names alike already holds, which the record cannot tell apart', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/mirror.check.mjs', '--name', 'mirrors', '--', ...records('mirrors', 'test/mirror.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('src/mirror.mjs:3  function mirror/map.arg0  another region the walk names alike already holds the broken form, so which of the two a run enters cannot be told\n');
    expect(answered.out).not.toMatch(/(?:Survived|Not reached)[^\n]*\n(?: {2}[^\n]*\n)*? {2}src\/mirror\.mjs:3 /);
  });

  it('leaves unbroken a region no row of the file as it is now carries', async () => {
    await recorded({ 'src/both.mjs': 'export function both(xs) {\n  const up = [xs[0] + 1];\n  const down = xs.filter(() => true);\n  return up[0] + down.length;\n}\n' });

    const answered = await run(['proves', '--file', 'test/both.check.mjs', '--name', 'maps both', '--', ...records('maps both', 'test/both.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('  src/both.mjs:2  function both/map.arg0  no region the file is cut into now is the one the record holds\n');
    expect(answered.out).toContain('  src/both.mjs:3  function both/map.arg0  no region the file is cut into now is the one the record holds\n');
  });

  it('leaves unbroken a region in a file the checkout no longer holds', async () => {
    const root = await recorded({ 'test/calls.check.mjs': "import { total } from '../src/total.mjs';\ntotal(2, 3);\n" });
    rmSync(join(root, 'src/log.mjs'));

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/calls.check.mjs', { file: 'test/total.check.mjs' })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Survived, the test passed with the region broken:\n  src/total.mjs:1-3  function total  returns nothing\n');
    expect(answered.out).toContain('Not broken:\n  src/log.mjs:1-3  function log  the checkout no longer holds the file, or the instrumenter does not cut it\n');
  });

  it('leaves unbroken a function with nothing in it to break', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/noop.check.mjs', '--name', 'calls noop', '--', ...records('calls noop', 'test/noop.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Not broken:\n  src/noop.mjs:1  function noop  it is empty already, so breaking it changes nothing\n');
  });

  it('leaves unbroken two regions alike in name and in what they hold, which the record cannot tell apart', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/twin.check.mjs', '--name', 'twins', '--', ...records('twins', 'test/twin.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('Noticed, the test failed with the region broken:\n  src/twin.mjs:1-3  function twin  returns nothing\n\nNot broken:\n  src/twin.mjs:2  function twin/map.arg0  more than one region of the file is the one the record holds, so which to break cannot be told\n');
  });

  it('refuses a test the record does not hold', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'no such test', '--', process.execPath, 'test/total.check.mjs']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.out).toBe('');
  });

  it('refuses an ask that names no test file, and one that names no command', async () => {
    await recorded();

    const noFile = await run(['proves', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);
    const noCommand = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds']);

    expect([noFile.code, noFile.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`proves` needs --file')]);
    expect([noCommand.code, noCommand.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`proves` needs a command that runs the test')]);
  });

  it('refuses a command that cannot be started', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', 'no-such-command-for-proves']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('`no-such-command-for-proves` could not be started: no such command');
  });

  it('breaks no more than its cap of regions, and counts the ones past it', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/many.check.mjs', '--name', 'calls', '--', ...records('calls', 'test/many.check.mjs')]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).toContain('  src/many.mjs:20  function f19  returns nothing\n\nNot broken:\n  1 more region the test entered was not tried: one ask breaks at most 20, fewest other tests first\n');
  });

  it('refuses a checkout whose configuration names a cache root, which the runs would record into', async () => {
    const root = await recorded({ 'variance.config.json': JSON.stringify({ cacheRoot: '.variance/cache' }) });
    const before = snapshot(root);

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs')]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('names a cache root');
    expect(snapshot(root)).toEqual(before);
  });

  it('refuses a command whose test stops with nothing broken, by what its record says', async () => {
    await recorded({ 'test/broken.check.mjs': 'process.exit(1);\n' });

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/broken.check.mjs', { file: 'test/total.check.mjs' })]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('the test stops with nothing broken');
  });

  it('refuses a command that leaves no record of how the test ended, whatever it exits', async () => {
    await recorded();

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', process.execPath, 'test/total.check.mjs']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('leaves no record of how the test ended');
  });

  it('refuses a command that runs another test of the file, one whose name only contains the asked name', async () => {
    await recorded();

    // `adds again` is a different test of the file, and its name holds `adds`: the record of its run is not the answer for `adds`.
    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds again', 'test/total.check.mjs', { file: 'test/total.check.mjs' })]);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('leaves no record of how the test ended');
  });

  it('judges each break by the record of its own run, not by the command exit code', async () => {
    await recorded();

    // The command exits 1 whatever happened: every break is judged by what its record says.
    const failing = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { exit: 1 })]);
    // And exits 0 whatever happened.
    const passing = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { exit: 0 })]);

    for (const answered of [failing, passing]) {
      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('Survived, the test passed with the region broken:\n  src/log.mjs:1-3  function log  returns nothing\n');
      expect(answered.out).toContain('Noticed, the test failed with the region broken:\n  src/total.mjs:1-3  function total  returns nothing\n');
    }
  });

  it('names a break the test passed without its run entering the region as not reached, not as a survivor', async () => {
    await recorded({ 'test/idle.check.mjs': "import { existsSync, writeFileSync } from 'node:fs';\nimport { total } from '../src/total.mjs';\nif (!existsSync(process.argv[2])) {\n  writeFileSync(process.argv[2], '');\n  total(2, 3);\n}\n" });
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-idle-')), 'ran');

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/idle.check.mjs', { file: 'test/total.check.mjs', args: [marker] })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Survived');
    expect(answered.out).toContain('Not reached, the test passed with the region broken, and its run never entered the region:\n  src/total.mjs:1-3  function total  returns nothing\n');
  });

  it('names a break whose run left no record as not judged, and does not guess from the exit code', async () => {
    await recorded();
    const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-once-')), 'ran');

    const answered = await run(['proves', '--file', 'test/total.check.mjs', '--name', 'adds', '--', ...records('adds', 'test/total.check.mjs', { once: marker })]);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out).not.toContain('Survived');
    expect(answered.out).not.toContain('Noticed');
    expect(answered.out).toContain('Not judged, the run left no record of how the test ended:\n  src/log.mjs:1-3  function log  the command exited 0\n');
  });

  describe('--source', () => {
    const asks = (file: string, source: string, command: readonly string[]) => run(['proves', '--file', file, '--source', source, '--', ...command]);

    it('names a row for each region of the file, the entry first, with the tests that survived its break', async () => {
      await recorded();

      const answered = await asks('test/sign.check.mjs', 'src/sign.mjs', records('signs', 'test/sign.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out.split('\n').slice(0, 5).map((line) => line.replace(/ in [\d.]+ s$/, ' in N s'))).toEqual([
        'src/sign.mjs  1 test, 3 regions, 3 runs in N s',
        '',
        '  src/sign.mjs:1-6  function sign  returns nothing  1/1 noticed',
        '  src/sign.mjs:2-4  branch in sign  skipped  0/1 noticed; survived: signs',
        '  src/sign.mjs:5  continuation in sign  skipped  1/1 noticed',
      ]);
    });

    it('breaks no more than its cap of regions, and counts the ones past it', async () => {
      await recorded();

      const answered = await asks('test/many.check.mjs', 'src/many.mjs', records('calls', 'test/many.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('20 runs');
      expect(answered.out).toContain('1 more region not tried: one ask breaks at most 20, fewest other tests first\n');
    });

    it('refuses a source file no test of the file entered, and a test file the record does not hold', async () => {
      await recorded();

      const unentered = await asks('test/total.check.mjs', 'src/ready.mjs', records('adds', 'test/total.check.mjs'));
      const unrecorded = await asks('test/nothing.check.mjs', 'src/log.mjs', records('adds', 'test/total.check.mjs'));

      expect([unentered.code, unentered.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('the recording holds no region of src/ready.mjs that a test of test/total.check.mjs entered')]);
      expect([unrecorded.code, unrecorded.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('the recording holds no test declared in test/nothing.check.mjs')]);
    });

    it('leaves unbroken a region whose source changed since the recording, and does not run it', async () => {
      const root = await recorded();
      writeFileSync(join(root, 'src/total.mjs'), SOURCES['src/total.mjs']!.replace('a + b', 'b + a'));

      const answered = await asks('test/total.check.mjs', 'src/total.mjs', records('adds', 'test/total.check.mjs'));

      expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
      expect(answered.out).toContain('0 runs');
      expect(answered.out).toContain('not broken: its source changed since the recording, so the record says nothing about it as it is now');
    });

    it('names a region whose break the command was still running at its deadline as hung, and one whose file no process read as not broken', async () => {
      await recorded();
      const marker = join(mkdtempSync(join(tmpdir(), 'va-proves-stall-')), 'ran');

      const hung = await asks('test/wait.check.mjs', 'src/ready.mjs', records('waits', 'test/wait.check.mjs'));
      const unread = await asks('test/stall.check.mjs', 'src/ready.mjs', records('stalls', 'test/stall.check.mjs', { args: [marker] }));

      expect(hung.out).toContain('0/1 noticed, 1 hung');
      expect(unread.out).toContain('not broken: no process the command started read the file, so the break was not run');
    });

    it('refuses a command that cannot be started, and a checkout whose configuration names a cache root', async () => {
      await recorded();
      const missing = await asks('test/total.check.mjs', 'src/log.mjs', ['no-such-command-for-proves']);
      await recorded({ 'variance.config.json': JSON.stringify({ cacheRoot: '.variance/cache' }) });
      const configured = await asks('test/total.check.mjs', 'src/log.mjs', records('adds', 'test/total.check.mjs'));

      expect([missing.code, missing.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('`no-such-command-for-proves` could not be started: no such command')]);
      expect([configured.code, configured.err]).toEqual([EXIT_OPERATOR, expect.stringContaining('names a cache root')]);
    });
  });
});

/** Every file under `root` with its text, the record among them. */
function snapshot(root: string): Record<string, string> {
  const files: Record<string, string> = {};
  const walk = (at: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path);
      else files[path] = readFileSync(path, 'latin1');
    }
  };
  walk(root);
  walk(process.env['VARIANCE_AUTHORITY_CACHE'] ?? '');
  return files;
}

/**
 * A checkout, committed and recorded at that commit with the regions the walk
 * cuts each file into: `adds` entered `total` and `log`, `adds again` entered
 * `total` too, `waits` and `stalls` entered `ready`, `calls` entered each of `MANY`, and
 * `signs` entered `sign`, its `if` and what follows it, `maps both` entered `both` and its two callbacks, `calls noop` entered `noop`, and `twins` entered `twin` and its two callbacks. `extra` files are written beside them first.
 */
async function recorded(extra: Readonly<Record<string, string>> = {}): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-proves-')));
  execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root, stdio: 'pipe' });
  for (const [file, text] of Object.entries({ ...SOURCES, ...extra })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('add', '.');
  git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', 'commit', '--quiet', '-m', 'recorded');
  process.chdir(root);
  const at = testCoverageFile(root);
  const tests = [
    { id: 'a', file: 'test/total.check.mjs', name: 'adds' },
    { id: 'o', file: 'test/other.check.mjs', name: 'adds again' },
    { id: 'w', file: 'test/wait.check.mjs', name: 'waits' },
    { id: 'm', file: 'test/many.check.mjs', name: 'calls' },
    { id: 's', file: 'test/sign.check.mjs', name: 'signs' },
    { id: 'b', file: 'test/both.check.mjs', name: 'maps both' },
    { id: 't', file: 'test/stall.check.mjs', name: 'stalls' },
    { id: 'n', file: 'test/noop.check.mjs', name: 'calls noop' },
    { id: 'i', file: 'test/twin.check.mjs', name: 'twins' },
    { id: 'p', file: 'test/pair.check.mjs', name: 'pairs' },
    { id: 'r', file: 'test/mirror.check.mjs', name: 'mirrors' },
  ];
  const files = tests.map(({ file }) => file);
  const fileOf = (test: number) => tests[test]?.file ?? '';
  const modules = Object.entries(ENTERED).map(([file, entered]) => {
    const cut = sourceCut(SOURCES[file]!, join(root, file), 'presence')!;
    return { file, sourceDigest: cut.sourceDigest, rows: cut.rows.map((row) => ({ row, entered: entered[`${row.name} ${row.path}`] ?? [] })) };
  });
  const none = 0xffffffff;
  const owners = modules.map(({ rows }) => Uint32Array.from(rows, ({ row }) => row.owner ?? none));
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: instrumentationId('presence'),
    commit: git('rev-parse', 'HEAD'),
    tests: files.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: modules.map(({ file, sourceDigest, rows }) => ({
      file,
      sourceDigest,
      instrumented: true,
      blocks: rows.map(({ row, entered }) => ({ ...row, testFiles: [...new Set(entered.map(fileOf))] })),
    })),
  });
  const shard = join(mkdtempSync(join(tmpdir(), 'va-proves-shard-')), 'run.bin');
  writeFileSync(shard, withCaseSections(readFileSync(at), { index: encodeAsSetExecutionIndex({
    tests,
    modules: modules.map(({ file, rows }) => ({
      file,
      blocks: rows.map(({ row: { kind, name, path, startLine, endLine, source }, entered }) => ({ kind, name, path, startLine, endLine, source, crossings: entered.map((test) => ({ test, distance: 0 })) })),
    })),
  }, owners) }));
  const { sections } = await landCases(at, {}, root, [{ path: shard, coverage: { tests: files.map((file) => ({ file, complete: true })) } }]);
  writeFileSync(at, withCaseSections(readFileSync(at), sections));
  return root;
}
