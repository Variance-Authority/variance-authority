import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { instrumentationId } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landCases } from '@variance-authority/sense/landing';
import { sourceCut, writeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withCaseSections } from '@variance-authority/sense/cases';
import { afterEach, beforeEach, vi } from 'vitest';
import '../bin.fixture.js';

/** What `variance proves` is tried over: a recorded checkout, and a command that runs a test and records how it went. */

const cwd = process.cwd();

/** The command a test runs in place of a test runner that records. */
const RECORDER = fileURLToPath(new URL('./proves-recorder.fixture.mjs', import.meta.url));
const requireSense = createRequire(import.meta.url);

/** The entries of `@variance-authority/sense` the recorder lands a run with. */
const RECORDER_ENTRIES = ['cases', 'coverage', 'execution', 'instrument', 'landing', 'record-location'];

/** Registers the environment each case of `variance proves` runs in: its own cache, and the recorder's build of the packages. */
export function useProvesEnvironment(): void {
  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-proves-cache-')));
    // The recorder is a process of its own, and loads the build of the packages this one does.
    vi.stubEnv('PROVES_SENSE', JSON.stringify(Object.fromEntries(RECORDER_ENTRIES.map((entry) => [entry, pathToFileURL(requireSense.resolve(`@variance-authority/sense/${entry}`)).href]))));
    vi.stubEnv('PROVES_REGIONS', JSON.stringify(Object.fromEntries(Object.entries(ENTERED).map(([file, entered]) => [file, Object.keys(entered)]))));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });
}

/**
 * A command that runs `check` and records how it went as the test `name`
 * (declared in `file` when that is not the check): what a runner under
 * `variance` does. `exit` is the command's own exit code, `unbrokenOnly`
 * has it record only a run that read the files as they were committed,
 * `unfinished` records the file's run as one that did not finish, `stallsShared` exits the shared run under its first break, and each of
 * `also` is one more test of the file, by its name and its check.
 */
export function records(name: string, check: string, { file, exit, unbrokenOnly = false, unfinished = false, stallsShared = false, args = [], also = [], suite }: { file?: string; exit?: number; unbrokenOnly?: boolean; unfinished?: boolean; stallsShared?: boolean; args?: readonly string[]; also?: readonly (readonly [string, string])[]; suite?: string } = {}): string[] {
  return [process.execPath, RECORDER, '--name', name, ...also.flatMap(([other, its]) => ['--also', other, its]), ...(file === undefined ? [] : ['--file', file]), ...(exit === undefined ? [] : ['--exit', String(exit)]), ...(unbrokenOnly ? ['--unbroken-only'] : []), ...(unfinished ? ['--unfinished'] : []), ...(stallsShared ? ['--stalls-shared'] : []), ...(suite === undefined ? [] : ['--suite', suite]), check, ...args];
}

const MANY = Array.from({ length: 21 }, (_, at) => `f${String(at).padStart(2, '0')}`);

export const SOURCES: Record<string, string> = {
  'src/total.mjs': 'export function total(a, b) {\n  return a + b;\n}\n',
  'src/log.mjs': 'export const log = (line) => {\n  globalThis.lines = [...(globalThis.lines ?? []), line];\n};\n',
  'src/ready.mjs': 'export function ready() {\n  return true;\n}\n',
  // The test: it logs, and asserts only the total.
  'test/total.check.mjs':
    "import { log } from '../src/log.mjs';\nimport { total } from '../src/total.mjs';\nlog('adding');\nif (total(2, 3) !== 5) process.exit(1);\n",
  'test/broken.check.mjs': 'process.exit(1);\n',
  // A test that waits on `ready`: emptied, it never returns true.
  'test/wait.check.mjs': "import { ready } from '../src/ready.mjs';\nwhile (!ready()) {}\n",
  // A test that calls `ready` in its first runs, as many as its second argument says, and on every later one stalls before it reads anything. A shared run, which the plan in its environment names, is not counted: it starts beside the unbroken runs, and which of them came third would decide which stalls.
  'test/stall.check.mjs':
    "import { openSync } from 'node:fs';\nimport { join } from 'node:path';\nconst [dir, reads] = process.argv.slice(2);\nlet run = 0;\nif (process.env.VARIANCE_AUTHORITY_BREAKS === undefined) for (;; run += 1) {\n  try {\n    openSync(join(dir, String(run)), 'wx');\n    break;\n  } catch {}\n}\nif (run >= Number(reads)) setInterval(() => {}, 1000);\nelse (await import('../src/ready.mjs')).ready();\n",
  // One more function than one ask breaks, each on its own line, and a test that calls them all.
  'src/many.mjs': MANY.map((name) => `export function ${name}() { return 0; }\n`).join(''),
  'test/many.check.mjs': `import * as many from '../src/many.mjs';\n${MANY.map((name) => `many.${name}();\n`).join('')}`,
  // A branch the test enters and does not assert, and a continuation it does.
  'src/sign.mjs': 'export function sign(n) {\n  if (n < 0) {\n    return -1;\n  }\n  return 1;\n}\n',
  // A test that reaches `sign`'s condition and does not take it.
  'test/sign-skips.mjs': "import { sign } from '../src/sign.mjs';\nif (sign(5) !== 1) process.exit(1);\n",
  'test/sign.check.mjs': "import { sign } from '../src/sign.mjs';\nsign(-2);\nif (sign(5) !== 1) process.exit(1);\n",
  // Two callbacks the walk names alike: the test reads what the first returns, and only how many the second does.
  'src/both.mjs': 'export function both(xs) {\n  const up = xs.map((x) => x + 1);\n  const down = xs.map((x) => x - 1);\n  return up[0] + down.length;\n}\n',
  'test/both.check.mjs': "import { both } from '../src/both.mjs';\nif (both([1]) !== 3) process.exit(1);\n",
  // Two callbacks the walk names alike, the first of which the test reaches on its first run only.
  'src/pair.mjs': 'export function pair(xs, again) {\n  const up = again ? [] : xs.map((x) => x + 1);\n  const down = xs.map((x) => x - 1);\n  return down.length + up.length;\n}\n',
  'test/pair.check.mjs':
    "import { existsSync, writeFileSync } from 'node:fs';\nimport { pair } from '../src/pair.mjs';\nconst again = existsSync(process.argv[2]);\nwriteFileSync(process.argv[2], '');\nif (pair([1], again) < 1) process.exit(1);\n",
  // Two functions, and a test file of two tests whose checks each call one of them.
  'src/halves.mjs': 'export function left() {\n  return 1;\n}\nexport function right() {\n  return 2;\n}\n',
  'test/halves.check.mjs': '// The tests of src/halves.mjs, each run by a check of its own.\n',
  'test/left.check.mjs': "import { left } from '../src/halves.mjs';\nif (left() !== 1) process.exit(1);\n",
  'test/right.check.mjs': "import { right } from '../src/halves.mjs';\nif (right() !== 2) process.exit(1);\n",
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

/** The part of a row the execution index holds. */
const pick = ({ kind, name, path, startLine, endLine, source }: { kind: string; name: string; path: string; startLine: number; endLine: number; source: string }) => ({ kind, name, path, startLine, endLine, source });

/** The tests that entered each region, by the region's name and path as the walk cuts the file. */
const ENTERED: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>> = {
  'src/both.mjs': { 'both entry': [5], 'both/map.arg0 entry': [5] },
  // Recorded by the run of the command that runs both its tests, not here.
  'src/halves.mjs': { 'left entry': [], 'right entry': [] },
  'src/log.mjs': { 'log entry': [0] },
  'src/noop.mjs': { 'noop entry': [7] },
  'src/mirror.mjs': { 'mirror entry': [10], 'mirror/map.arg0 entry': [10] },
  'src/pair.mjs': { 'pair entry': [9], 'pair/map.arg0 entry': [9] },
  'src/twin.mjs': { 'twin entry': [8], 'twin/map.arg0 entry': [8] },
  'src/many.mjs': Object.fromEntries(MANY.map((name) => [`${name} entry`, [3]])),
  'src/ready.mjs': { 'ready entry': [2, 6] },
  'src/sign.mjs': { 'sign entry': [4, 11], 'sign if#0/then': [4], 'sign if#0/after': [4, 11] },
  'src/total.mjs': { 'total entry': [0, 1] },
};

/** A port nothing holds, for a server a test or its command starts. */
export async function freePort(): Promise<number> {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, 'close');
  return port;
}

/** Every file under `root` with its text, the record among them; the verdicts `proves` keeps are left out, as what it writes on purpose. */
export function snapshot(root: string): Record<string, string> {
  const files: Record<string, string> = {};
  const kept = join(process.env['VARIANCE_AUTHORITY_CACHE'] ?? '', 'proves');
  const walk = (at: string): void => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const path = join(at, entry.name);
      if (path === kept) continue;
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
 * Given `suites`, the checkout declares them and each holds that same record.
 */
export async function recorded(extra: Readonly<Record<string, string>> = {}, suites: readonly string[] = []): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-proves-')));
  execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root, stdio: 'pipe' });
  const declared = suites.length === 0 ? {} : { 'variance.config.json': JSON.stringify({ suites: Object.fromEntries(suites.map((suite) => [suite, { kind: 'unit' }])) }) };
  for (const [file, text] of Object.entries({ ...SOURCES, ...declared, ...extra })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const author = ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com'];
  for (const args of [['add', '.'], [...author, 'commit', '--quiet', '-m', 'recorded']]) git(...args);
  process.chdir(root);
  const at = testCoverageFile(root, { suite: suites[0] });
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
    { id: 'k', file: 'test/sign.check.mjs', name: 'skips' },
  ];
  const files = [...new Set(tests.map(({ file }) => file))];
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
  const index = encodeAsSetExecutionIndex({
    tests,
    modules: modules.map(({ file, rows }) => ({
      file,
      blocks: rows.map(({ row, entered }) => ({ ...pick(row), crossings: entered.map((test) => ({ test, distance: 0 })) })),
    })),
  }, owners);
  writeFileSync(shard, withCaseSections(readFileSync(at), { index }));
  const { sections } = await landCases(at, {}, root, { path: shard, coverage: { tests: files.map((file) => ({ file, complete: true })) } });
  writeFileSync(at, withCaseSections(readFileSync(at), sections));
  for (const suite of suites.slice(1)) {
    const into = testCoverageFile(root, { suite });
    mkdirSync(dirname(into), { recursive: true });
    copyFileSync(at, into);
  }
  return root;
}
