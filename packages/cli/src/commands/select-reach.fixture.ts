import { execFileSync } from 'node:child_process';
import { digestString } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { written } from './select-tested.fixture.js';

/**
 * A checkout whose suite `unit` rests on more than its tests import.
 *
 * `unit` declares its setup, which imports a harness; the repository declares `.nvmrc`; the suite
 * `browser` declares a setup of its own. One test's run recorded a setup as its precondition, and
 * another setup is imported by nothing and declared by nobody. The lockfile installs a package the
 * code imports, one beneath it, one for each setup that a run rests on, one imported as a type, one
 * that nothing imports, and one that only the runner config names, as a string.
 */
const PAD = "import lib from 'code-lib';\nexport function pad(text: string): string {\n  return lib(text);\n}\n";
const SHAPE = "import type { Shape } from 'type-lib';\nexport const shape: Shape = {};\n";

/** The test files, by the part each plays. */
export const TESTS = {
  user: 'test/user.test.ts',
  loader: 'test/loader.test.ts',
  governed: 'test/governed.test.ts',
  shaper: 'test/shaper.test.ts',
} as const;

const TEXTS = {
  'package.json': '{"name":"root","dependencies":{"code-lib":"^1.0.0","setup-lib":"^1.0.0","given-lib":"^1.0.0","type-lib":"^1.0.0","idle-lib":"^1.0.0","wired-lib":"^1.0.0"}}\n',
  'variance.config.json': JSON.stringify({
    before: ['.nvmrc'],
    suites: { unit: { kind: 'unit', before: ['setup/unit.ts'] }, browser: { kind: 'unit', before: ['setup/browser.ts'] } },
  }),
  '.nvmrc': '22\n',
  'vitest.config.ts': "export default { test: { environment: 'wired-lib' } };\n",
  'src/pad.ts': PAD,
  'src/shape.ts': SHAPE,
  'setup/unit.ts': "import 'setup-lib';\nimport './harness';\nexport const ready = 1;\n",
  'setup/harness.ts': 'export const harness = 1;\n',
  'setup/undeclared.ts': 'export const undeclared = 1;\n',
  'setup/given.ts': "import 'given-lib';\nexport const given = 1;\n",
  'setup/browser.ts': 'export const browser = 1;\n',
  [TESTS.user]: "import { pad } from '../src/pad';\nit('reads', () => pad(''));\n",
  [TESTS.loader]: "import { pad } from '../src/pad';\nit('reads', () => typeof pad);\n",
  [TESTS.governed]: "it('reads', () => {});\n",
  [TESTS.shaper]: "import { shape } from '../src/shape';\nit('reads', () => shape);\n",
};
const LATER = { 'NOTES.md': 'later\n', 'src/later.ts': 'export const later = 1;\n' };

/** Every package of the install, with what it depends on. */
const PACKAGES = { 'code-lib': ['deep-lib'], 'deep-lib': [], 'setup-lib': [], 'given-lib': [], 'type-lib': [], 'idle-lib': [], 'wired-lib': [] } as const;
const LOCK = 'package-lock.json';

/** Each piece of a change: a file and its edit, or a package the install moves. */
export const PIECES = {
  code: { file: 'src/pad.ts', from: 'lib(text)', to: 'lib(text + 1)' },
  declared: { file: 'setup/unit.ts', from: 'ready = 1', to: 'ready = 2' },
  beneath: { file: 'setup/harness.ts', from: '= 1', to: '= 2' },
  everySuite: { file: '.nvmrc', from: '22', to: '24' },
  otherSuite: { file: 'setup/browser.ts', from: '= 1', to: '= 2' },
  recorded: { file: 'setup/given.ts', from: 'given = 1', to: 'given = 2' },
  undeclared: { file: 'setup/undeclared.ts', from: '= 1', to: '= 2' },
  bumped: { bump: 'code-lib' },
  deep: { bump: 'deep-lib' },
  setupLib: { bump: 'setup-lib' },
  givenLib: { bump: 'given-lib' },
  typeLib: { bump: 'type-lib' },
  idleLib: { bump: 'idle-lib' },
  wiredLib: { bump: 'wired-lib' },
  unreadable: { file: LOCK, from: /[^]*/u, to: 'not a lockfile\n' },
} as const;
export type Piece = keyof typeof PIECES;

/** The file whose diff carries `piece`: a moved package is in the lockfile's. */
export const fileOf = (piece: (typeof PIECES)[Piece]): string => ('bump' in piece ? LOCK : piece.file);

function lock(bumped: readonly string[]): string {
  const entries = Object.entries(PACKAGES).map(([name, needs]) => {
    const version = bumped.includes(name) ? '1.1.0' : '1.0.0';
    return [`node_modules/${name}`, {
      version, integrity: `sha512-${name}-${version}==`,
      ...(needs.length === 0 ? {} : { dependencies: Object.fromEntries(needs.map((need) => [need, '^1.0.0'])) }),
    }];
  });
  return JSON.stringify({ name: 'root', lockfileVersion: 3, packages: { '': JSON.parse(TEXTS['package.json']), ...Object.fromEntries(entries) } });
}

export interface Evidence {
  readonly record: string;
  readonly index: string;
}

/** The checkout at `root`, committed, recorded and indexed as `evidence` says. It moves the process there. */
export async function resting(root: string, { record, index }: Evidence): Promise<void> {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = (message: string): void => {
    git('add', '-A');
    git('-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-m', message);
  };
  await written(root, { ...TEXTS, [LOCK]: lock([]) });
  git('init', '--quiet', '--initial-branch', 'main');
  commit('start');
  process.chdir(root);
  if (index === 'old') await indexOutput({ cwd: root });
  await written(root, LATER);
  commit('later');
  if (index === 'current') await indexOutput({ cwd: root });
  if (record !== 'none') await recorded(root, git('rev-parse', 'HEAD'));
}

/** Leaves the files a piece may be in as they were committed, with `change` made on top. */
export async function changed(root: string, change: readonly string[]): Promise<void> {
  const pieces = change.map((name) => PIECES[name as Piece]);
  const texts: Record<string, string> = { [LOCK]: lock(pieces.flatMap((piece) => ('bump' in piece ? [piece.bump] : []))) };
  for (const piece of Object.values(PIECES)) {
    if ('bump' in piece || piece.file === LOCK) continue;
    texts[piece.file] = TEXTS[piece.file];
  }
  for (const piece of pieces) if ('file' in piece) texts[piece.file] = texts[piece.file]!.replace(piece.from, piece.to);
  await written(root, texts);
}

async function recorded(root: string, commit: string): Promise<void> {
  const block = (ordinal: number, kind: 'module' | 'function', name: string, startLine: number, endLine: number, testFiles: readonly string[]) => ({
    ordinal, kind, digest: digestString(name), name, path: kind === 'module' ? 'module' : name, startLine, endLine, source: true, testFiles,
    ...(kind === 'module' ? {} : { owner: 0 }),
  });
  await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: Object.values(TESTS).sort(codeUnitOrder).map((file) => ({
      file, complete: true, duration: 1_000, preconditions: file === TESTS.governed ? [{ name: 'setup/given.ts', digest: digestString(TEXTS['setup/given.ts']) }] : [],
    })),
    modules: [
      { file: 'src/pad.ts', sourceDigest: digestString(PAD), instrumented: true, blocks: [
        block(0, 'module', 'pad.ts', 1, 4, [TESTS.loader, TESTS.user]), block(1, 'function', 'pad', 2, 4, [TESTS.user]),
      ] },
      { file: 'src/shape.ts', sourceDigest: digestString(SHAPE), instrumented: true, blocks: [block(0, 'module', 'shape.ts', 1, 2, [TESTS.shaper])] },
    ],
  });
}
