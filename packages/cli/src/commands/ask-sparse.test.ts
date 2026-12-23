import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { encodeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withCaseSections } from '@variance-authority/sense/cases';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';

/**
 * A sparse checkout holds the same commit as a full one; it only leaves some
 * tracked files off the disk. Every question about a path outside the cone is
 * answered from git's objects as a full checkout answers it from the disk,
 * and a partial clone that holds neither says the file is not held. Each
 * checkout is a clone of one commit with its own cache, so none starts from
 * another's index, sparse in the cone `packages/a`, or under a sparse index
 * that holds each directory outside it as one entry. No Watchman serves them.
 * Each holds one recording of a case outside the cone that ran `computeTotal`,
 * so the journeys `variance index` walks and the case body `ask orient` packs
 * read the files the cone leaves out.
 */

const FILES: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({ name: 'fx-root', private: true }),
  'packages/a/src/index.ts':
    "import { computeTotal } from '../../b/src/index.js';\n\n/** Checks the alpha cart out at its total. */\nexport function alphaCheckout(prices: number[]): number {\n  return computeTotal(prices);\n}\n",
  'packages/b/src/index.ts': "export { computeTotal, BETA_LIMIT } from './total.js';\n",
  'packages/b/src/total.ts':
    '/** Sums prices under the beta ceiling. */\nexport function computeTotal(prices: number[]): number {\n  return Math.min(prices.reduce((sum, price) => sum + price, 0), BETA_LIMIT);\n}\n\nexport const BETA_LIMIT = 100;\n',
  'packages/b/test/total.test.ts': "import { computeTotal } from '../src/total.js';\n\nit('sums', () => {\n  computeTotal([1, 2]);\n});\n",
  'packages/c/src/index.ts':
    "import { alphaCheckout } from '../../a/src/index.js';\nimport { BETA_LIMIT, computeTotal } from '../../b/src/index.js';\n\n/** Reports the gamma total against the limit. */\nexport function gammaReport(prices: number[]): string {\n  return `${alphaCheckout(prices)} ${computeTotal(prices)} of ${BETA_LIMIT}`;\n}\n",
};

/**
 * The same code as members of a workspace, each imported by its name, so the
 * cone leaves out members, their manifests and the sources they publish:
 * `@fx/b` publishes `dist`, which only its `tsconfig.json` maps back to
 * source, and `@fx/d` wildcard subpaths, which name no file until the
 * checkout's files are matched against them.
 */
const WORKSPACE: Readonly<Record<string, string>> = {
  'package.json': JSON.stringify({ name: 'fx-root', private: true, workspaces: ['packages/*'] }),
  'packages/a/package.json': JSON.stringify({ name: '@fx/a', exports: { '.': './src/index.ts' } }),
  'packages/a/src/index.ts':
    "import { computeTotal } from '@fx/b';\nimport { deltaRate } from '@fx/d/rate';\nimport { deltaLabel } from '@fx/d/labels/en.js';\n\n/** Checks the alpha cart out at its total. */\nexport function alphaCheckout(prices: number[]): number {\n  return computeTotal(prices) * deltaRate(deltaLabel);\n}\n",
  'packages/b/package.json': JSON.stringify({ name: '@fx/b', exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } } }),
  'packages/b/tsconfig.json': JSON.stringify({ compilerOptions: { rootDir: 'src', outDir: 'dist' } }),
  'packages/b/src/index.ts': FILES['packages/b/src/index.ts']!,
  'packages/b/src/total.ts': FILES['packages/b/src/total.ts']!,
  'packages/d/package.json': JSON.stringify({ name: '@fx/d', exports: { './*': './src/*.ts', './labels/*': './src/labels/*' } }),
  'packages/d/src/rate.ts': '/** The delta rate a label is charged at. */\nexport function deltaRate(label: string): number {\n  return label.length;\n}\n',
  'packages/d/src/labels/en.ts': '/** The delta label in English. */\nexport const deltaLabel = "delta";\n',
  'packages/c/package.json': JSON.stringify({ name: '@fx/c', exports: { '.': './src/index.ts' } }),
  'packages/c/src/index.ts':
    "import { alphaCheckout } from '@fx/a';\nimport { BETA_LIMIT, computeTotal } from '@fx/b';\n\n/** Reports the gamma total against the limit. */\nexport function gammaReport(prices: number[]): string {\n  return `${alphaCheckout(prices)} ${computeTotal(prices)} of ${BETA_LIMIT}`;\n}\n",
};

/** The workspace whose cone leaves `@fx/b`'s `tsconfig.json` to a filter this scan does not apply. */
const FILTERED: Readonly<Record<string, string>> = { ...WORKSPACE, '.gitattributes': 'packages/b/tsconfig.json filter=upper\n' };

/** The question whose answer packs the recorded case's body. */
const ORIENT = 'ask orient --files packages/b/src/total.ts:2 --budget 2000';

/** The questions a full checkout and a sparse one must answer alike. */
const QUESTIONS: readonly (readonly string[])[] = [
  ['ask', 'symbol', '--name', 'computeTotal'],
  ['ask', 'symbol', '--name', 'BETA_LIMIT'],
  ['ask', 'symbol', '--name', 'gammaReport'],
  ['ask', 'symbol', '--name', 'alphaCheckout'],
  ['ask', 'uses', '--name', 'computeTotal'],
  ['ask', 'uses', '--name', 'computeTotal', '--consumer', 'packages/c/src/index.ts'],
  ['ask', 'uses', '--name', 'alphaCheckout'],
  ['ask', 'search', '--query', 'sums prices ceiling'],
  ['ask', 'search', '--query', 'gamma report'],
  ['ask', 'grep', '--query', 'computeTotal', '--from', 'packages/b'],
  ['ask', 'grep', '--query', 'computeTotal', '--from', 'packages/'],
  ORIENT.split(' '),
  ['journeys', '--file', 'packages/b/src/total.ts'],
];

/** The questions a workspace's sparse checkout must answer as its full one does. */
const WORKSPACE_QUESTIONS: readonly (readonly string[])[] = [
  ['ask', 'packages'],
  ['ask', 'symbol', '--name', 'computeTotal'],
  ['ask', 'symbol', '--name', 'alphaCheckout'],
  ['ask', 'symbol', '--name', 'gammaReport'],
  ['ask', 'uses', '--name', 'computeTotal'],
  ['ask', 'uses', '--name', 'alphaCheckout'],
  ['ask', 'search', '--query', 'sums prices ceiling'],
  ['ask', 'search', '--query', 'gamma report'],
  ['ask', 'symbol', '--name', 'deltaRate'],
  ['ask', 'symbol', '--name', 'deltaLabel'],
];

const made: string[] = [];
const cwd = process.cwd();
let origin = '';
let workspaceOrigin = '';
let filteredOrigin = '';

function temporary(prefix: string): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(path);
  return path;
}

function git(at: string, ...args: string[]): void {
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'protocol.file.allow=always', ...args], { cwd: at, stdio: 'pipe' });
}

/** A clone of `from`'s commit made with `options`, then sparse in `packages/a` with `cone`'s flags, unless it is `false`. */
function clone(name: string, options: readonly string[], cone: false | readonly string[], from = origin): string {
  const at = temporary(`va-sparse-${name}-`);
  git(at, 'clone', '--quiet', ...options, `file://${from}`, 'checkout');
  const root = join(at, 'checkout');
  if (cone !== false) git(root, 'sparse-checkout', 'set', '--cone', ...cone, 'packages/a');
  return root;
}

/** The recording a run of `sums` leaves at `root`'s commit: it ran `computeTotal`. */
function record(root: string): void {
  const at = testCoverageFile(root);
  mkdirSync(dirname(at), { recursive: true });
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const coverage = encodeTestCoverage({ version: 3, instrumentation: 'fixture', tests: [], modules: [], commit });
  const block = { kind: 'function', name: 'computeTotal', path: 'computeTotal', startLine: 2, endLine: 4, source: true };
  writeFileSync(at, withCaseSections(coverage, {
    index: encodeAsSetExecutionIndex({
      tests: [{ id: 'packages/b/test/total.test.ts > sums', file: 'packages/b/test/total.test.ts', name: 'sums', stopped: false }],
      modules: [{ file: 'packages/b/src/total.ts', blocks: [{ ...block, crossings: [{ test: 0, distance: 0 }] }] }],
    }),
  }));
}

/** Every answer `root` gives, its own path spelled `<root>`, after `variance index` in its own cache. */
async function answers(root: string, questions = QUESTIONS): Promise<Record<string, string>> {
  const cache = temporary('va-sparse-cache-');
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  record(root);
  process.chdir(root);
  const said: Record<string, string> = {};
  const run = async (argv: readonly string[]) => {
    let text = '';
    const code = await main(argv, { out: (part) => { text += part; }, err: (part) => { text += part; } });
    return `${code}\n${text.split(cache).join('<cache>').split(root).join('<root>').replace(/Snapshot \S+/g, 'Snapshot <at>')}`;
  };
  const indexed = (await run(['index'])).split('\n');
  said.index = indexed[0]!;
  said.journeys = indexed.find((line) => line.startsWith('journeys:')) ?? '';
  for (const question of questions) said[question.join(' ')] = await run(question);
  return said;
}

/** A bare repository holding one commit of `files`, which a clone may filter. */
function committed(files: Readonly<Record<string, string>>): string {
  const source = temporary('va-sparse-source-');
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(source, path)), { recursive: true });
    writeFileSync(join(source, path), text);
  }
  git(source, 'init', '--quiet', '--initial-branch', 'main');
  git(source, 'add', '-A');
  git(source, 'commit', '--quiet', '-m', 'fixture');
  const bare = join(temporary('va-sparse-bare-'), 'origin.git');
  git(dirname(bare), 'clone', '--quiet', '--bare', source, bare);
  git(bare, 'config', 'uploadpack.allowFilter', 'true');
  return bare;
}

beforeAll(() => {
  origin = committed(FILES);
  workspaceOrigin = committed(WORKSPACE);
  filteredOrigin = committed(FILTERED);
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

afterAll(() => {
  for (const path of made) rmSync(path, { recursive: true, force: true });
});

describe('a sparse checkout asked about paths outside its cone', () => {
  // Watchman is asked over a socket nothing listens on: no real watch is made.
  const unwatched = () => vi.stubEnv('WATCHMAN_SOCK', join(tmpdir(), 'va-sparse-no-watchman'));

  it('answers every question as a full checkout of the same commit does', { timeout: 120_000 }, async () => {
    unwatched();
    const full = await answers(clone('full', [], false));
    expect(full.journeys).toMatch(/^journeys: 1 case walked; a caller is placed for 1 of the 1 functions/);
    expect(full[ORIENT]).toContain('==> packages/b/test/total.test.ts:3-5  case `sums`, which ran the line <==');
    unwatched();
    const sparse = await answers(clone('sparse', [], []));
    expect(sparse).toEqual(full);
  });

  it('answers every question as a full checkout does where its index holds the cone as directories', { timeout: 120_000 }, async () => {
    unwatched();
    const full = await answers(clone('full', [], false));
    unwatched();
    const sparse = await answers(clone('sparse-index', [], ['--sparse-index']));
    expect(sparse).toEqual(full);
  });

  it('says a file is not held where a partial clone holds no blob for it', { timeout: 120_000 }, async () => {
    unwatched();
    const root = clone('partial', ['--filter=blob:none', '--sparse'], []);
    const said = await answers(root);
    // The walk skips each file it cannot read, as it skips a file the commit
    // never held, and names the first in its seeds' order, the recorded module,
    // however its threads ran.
    expect(said.journeys).toBe(
      "journeys: 1 case walked; a caller is placed for 0 of the 1 functions the cases entered, counted once per case that entered each (0%); 0 distinct calls, 1 distinct package flow; 2 left-out files not read (first: packages/b/src/total.ts is not held: the checkout leaves it out of the working tree, and git's objects hold no blob for it)",
    );
    expect(said['ask uses --name computeTotal']).toMatch(/packages\/b\/src\/total\.ts is not held|are not held: .*packages\/b\/src\/total\.ts/);
  });
});

describe('a sparse checkout of a workspace whose cone leaves members out', () => {
  const unwatched = () => vi.stubEnv('WATCHMAN_SOCK', join(tmpdir(), 'va-sparse-no-watchman'));

  it('lists and reads the members it leaves out as a full checkout of the same commit does', { timeout: 120_000 }, async () => {
    unwatched();
    const full = await answers(clone('workspace-full', [], false, workspaceOrigin), WORKSPACE_QUESTIONS);
    unwatched();
    const sparse = await answers(clone('workspace-sparse', [], [], workspaceOrigin), WORKSPACE_QUESTIONS);
    expect(sparse).toEqual(full);
  });

  it('lists and reads them so where its index holds the cone as directories', { timeout: 120_000 }, async () => {
    unwatched();
    const full = await answers(clone('workspace-full', [], false, workspaceOrigin), WORKSPACE_QUESTIONS);
    unwatched();
    const sparse = await answers(clone('workspace-sparse-index', [], ['--sparse-index'], workspaceOrigin), WORKSPACE_QUESTIONS);
    expect(sparse).toEqual(full);
  });

  it('says why it does not read a left-out config whose blob checkout would rewrite', { timeout: 120_000 }, async () => {
    unwatched();
    const root = clone('workspace-filtered', [], false, filteredOrigin);
    git(root, 'config', 'filter.upper.smudge', 'tr a-z A-Z');
    git(root, 'sparse-checkout', 'set', '--cone', 'packages/a');
    const said = await answers(root, [['ask', 'packages']]);
    expect(said['ask packages']).toContain('packages/b/tsconfig.json is not read: the checkout leaves it out of the working tree, and would rewrite its blob through the `upper` filter');
  });
});
