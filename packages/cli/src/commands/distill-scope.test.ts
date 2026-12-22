import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withCaseSections } from '@variance-authority/sense/cases';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

const cwd = process.cwd();
const made: string[] = [];

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-distill-scope-cache-')));
  made.push(process.env['VARIANCE_AUTHORITY_CACHE']);
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

const UNIT = ['app/test/cart.test.ts', 'lib/test/price.test.ts'];
const E2E = ['e2e/checkout.test.ts'];

// Every test file imports the cart; the cart imports a chart no case draws.
const SOURCES: Readonly<Record<string, string>> = {
  ...Object.fromEntries([...UNIT, ...E2E].map((file) => [file, "import { Cart } from '../../src/cart';\n".replace('../../', file.startsWith('e2e/') ? '../' : '../../')])),
  'src/cart.ts': "import { Chart } from './chart';\nexport const Cart = [Chart];\n",
  'src/chart.ts': 'export const Chart = 1;\n',
};

/** The same checkout as two packages: the root's, and `ui`, which holds the chart. */
const PACKAGES: Readonly<Record<string, string>> = {
  ...SOURCES,
  'package.json': JSON.stringify({ name: 'shop', workspaces: ['ui'] }),
  'ui/package.json': JSON.stringify({ name: '@shop/ui' }),
  'src/cart.ts': "import { Chart } from '../ui/chart';\nexport const Cart = [Chart];\n",
  'ui/chart.ts': SOURCES['src/chart.ts']!,
};

/** A record holding `files`, each with one finished case that entered the cart and not the chart. */
async function recorded(at: string, files: readonly string[], chart: string): Promise<void> {
  const row = (file: string, endLine: number) => ({
    file, sourceDigest: file, instrumented: true, blocks: [
      { ordinal: 0, kind: 'module' as const, digest: `${file}#0`, name: '', path: '', source: true, testFiles: files, loadedBy: files, startLine: 1, endLine },
      { ordinal: 1, kind: 'function' as const, owner: 0, digest: `${file}#1`, name: 'main', path: 'main', source: true, testFiles: files, startLine: 2, endLine: 2 },
    ],
  });
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: files.map((file) => ({ file, complete: true, preconditions: [], phases: { collect: 5, cases: 0 } })),
    modules: [row('src/cart.ts', 5), row(chart, 30)],
  });
  const block = { kind: 'function', name: 'main', path: 'main', startLine: 2, endLine: 2, source: true };
  writeFileSync(at, withCaseSections(readFileSync(at), {
    index: encodeAsSetExecutionIndex({
      tests: files.map((file) => ({ id: `${file} > one`, file, name: 'one', stopped: false })),
      modules: [
        { file: 'src/cart.ts', blocks: [{ ...block, crossings: files.map((_, test) => ({ test, distance: 0 })) }] },
        { file: chart, blocks: [{ ...block, crossings: [] }] },
      ],
    }),
  }));
}

/** A checkout declaring a `unit` and an `e2e` suite, each recorded, with its sources indexed; or, declaring none, one record. */
async function checkout(suites: { readonly unit?: boolean; readonly e2e: boolean } | 'undeclared' = { e2e: true }, sources = SOURCES): Promise<string> {
  const chart = 'ui/chart.ts' in sources ? 'ui/chart.ts' : 'src/chart.ts';
  // The cache is keyed by the path the checkout is at, which a temporary directory's name is not on macOS.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-distill-scope-')));
  made.push(root);
  execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root, stdio: 'pipe' });
  process.chdir(root);
  if (suites !== 'undeclared') writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } } }));
  for (const [file, text] of Object.entries(sources)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  execFileSync('git', ['add', '.'], { cwd: root, stdio: 'pipe' });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'source'], { cwd: root, stdio: 'pipe' });
  if (suites === 'undeclared') await recorded(testCoverageFile(root), [...UNIT, ...E2E], chart);
  else {
    if (suites.unit !== false) await recorded(testCoverageFile(root, { suite: 'unit' }), UNIT, chart);
    if (suites.e2e) await recorded(testCoverageFile(root, { suite: 'e2e' }), E2E, chart);
  }
  // Published as a pipeline publishes it: under CI a reader refuses to build the index itself.
  expect((await run(['index'])).code).toBe(EXIT_CLEAN);
  return root;
}

describe('distill over a scope of test files', () => {
  it('reads every declared suite when no scope is named', async () => {
    await checkout();

    const answer = await run(['distill']);

    expect(answer.err).toBe('');
    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toContain('every test file in suites e2e, unit: 3 test file(s), each read.');
    expect(answer.out).toContain('  src/cart.ts imports src/chart.ts: 1 module(s) in 3 test file(s), 90 line(s)');
    // One directory of source and no package: there is nothing to sum by.
    expect(answer.out).not.toContain('Between packages');
  });

  it('sums the imports by the packages they cross between, the root\'s as `.`', async () => {
    await checkout({ e2e: true }, PACKAGES);

    const answer = await run(['distill']);

    expect(answer.err).toBe('');
    expect(answer.out).toContain('  . from ui: 90 line(s) in 3 test file(s), most behind src/cart.ts imports ui/chart.ts');
  });

  it('reads one suite when `--suite` names it', async () => {
    await checkout();

    const json = JSON.parse((await run(['distill', '--suite', 'unit', '--format', 'json'])).out);

    expect(json.suites).toEqual(['unit']);
    expect(json.spills).toEqual([{
      cause: { kind: 'import', importer: 'src/cart.ts', imported: 'src/chart.ts' },
      modules: ['src/chart.ts'],
      files: UNIT,
      lines: 60,
    }]);
  });

  it('reads the test files under the directory `--from` names, in every suite', async () => {
    await checkout();

    const answer = await run(['distill', '--from', 'app/']);

    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toContain('app in suite unit: 1 test file(s), each read.');
    expect(answer.out).toContain('  src/cart.ts imports src/chart.ts: 1 module(s) in 1 test file(s), 30 line(s)');
  });

  it('reads `--from` the way the record spells a directory, from the checkout', async () => {
    // A shell hands over `./app`, `lib/../app` and an editor's absolute path;
    // each is one directory, and the record names it from the root with `/`.
    const root = await checkout();

    for (const asked of ['./app', 'lib/../app', join(root, 'app')]) {
      const answer = await run(['distill', '--from', asked]);
      expect(answer.err).toBe('');
      expect(answer.out).toContain('app in suite unit: 1 test file(s), each read.');
    }
  });

  it('refuses a `--from` outside the checkout rather than reading nothing under it', async () => {
    const root = await checkout();
    const elsewhere = join(dirname(root), 'elsewhere');

    const answer = await run(['distill', '--from', elsewhere]);

    expect(answer.code).toBe(EXIT_OPERATOR);
    expect(answer.err).toContain(`${elsewhere} is outside the checkout at ${root}`);
  });

  it('names a declared suite that has not recorded, and reads the rest', async () => {
    await checkout({ e2e: false });

    const answer = await run(['distill']);

    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toContain('every test file in suite unit: 2 test file(s), each read.');
    expect(answer.out).toContain('Not recorded: suite e2e.');
  });

  it('reads the one record of a repository that declares no suites', async () => {
    await checkout('undeclared');

    const answer = await run(['distill']);

    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out).toContain('every test file: 3 test file(s), each read.');
  });

  it('refuses, naming every declared suite, when none has recorded', async () => {
    await checkout({ unit: false, e2e: false });

    const answer = await run(['distill']);

    expect(answer.code).toBe(EXIT_OPERATOR);
    expect(answer.err).toContain('none of the suites it declares, "e2e", "unit", has a per-case index');
    // A whole run is often impossible where the question is asked, so the refusal sends nobody to one.
    expect(answer.err).not.toMatch(/\b(run|re-run|rerun|record) (the|it|this|that|again)\b|withTestSelection/i);
  });

  it('refuses a record `--execution` names where nothing is recorded', async () => {
    const root = await checkout();

    const answer = await run(['distill', '--execution', join(root, 'missing.bin')]);

    expect(answer.code).toBe(EXIT_OPERATOR);
    expect(answer.err).toContain(`nothing is recorded at ${join(root, 'missing.bin')}`);
  });

  it('refuses `--from` beside `--test` or `--file`, which name one case or one file', async () => {
    await checkout();

    const answer = await run(['distill', '--from', 'app', '--file', 'cart.test']);

    expect(answer.code).toBe(EXIT_OPERATOR);
    expect(answer.err).toContain('--from');
  });

  it('writes one JSON line for each test file of the scope with `--format jsonl`', async () => {
    await checkout();

    const answer = await run(['distill', '--format', 'jsonl']);

    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out.endsWith('\n')).toBe(true);
    const row = (suite: string, file: string) =>
      ({ suite, file, cases: 1, time: { collect: 5, cases: 0 }, loaded: { modules: 2, lines: 35 }, unentered: { modules: 1, lines: 30 } });
    expect(answer.out.trimEnd().split('\n').map((line) => JSON.parse(line))).toEqual([
      row('e2e', E2E[0]!),
      ...UNIT.map((file) => row('unit', file)),
    ]);
  });

  it('names a suite that has not recorded on stderr, beside the rows of the rest', async () => {
    await checkout({ e2e: false });

    const answer = await run(['distill', '--format', 'jsonl']);

    expect(answer.code).toBe(EXIT_CLEAN);
    expect(answer.out.trimEnd().split('\n')).toHaveLength(UNIT.length);
    expect(answer.err).toBe('Not recorded: suite e2e.\n');
  });

  it('refuses `--format jsonl` beside `--test` or `--file`, which read no scope', async () => {
    await checkout();

    const answers = [
      await run(['distill', '--file', 'cart.test', '--format', 'jsonl']),
      await run(['distill', '--test', 'cart.test > adds', '--format', 'jsonl']),
    ];

    for (const answer of answers) {
      expect(answer.code).toBe(EXIT_OPERATOR);
      expect(answer.err).toContain('`--format jsonl` writes one line for each test file of a scope');
    }
  });

  it('names jsonl among the formats when it refuses one it does not write', async () => {
    await checkout();

    const answer = await run(['distill', '--format', 'yaml']);

    expect(answer.code).toBe(EXIT_OPERATOR);
    expect(answer.err).toContain('--format must be text, json or jsonl, not `yaml`');
  });
});
