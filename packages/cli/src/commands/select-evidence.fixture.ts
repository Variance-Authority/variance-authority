import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { sourceCut, writeTestCoverage } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { git } from './mainline-fixture.js';
import { DEV, blockIndexUpdate, written } from './select-tested.fixture.js';

type Coverage = Parameters<typeof writeTestCoverage>[1];

/** What a selection is asked over: the state of the record, and of the source index. */
export interface Evidence {
  readonly record: string;
  /** `current` is an index of the checkout, `old` one of the commit before `later` came. */
  readonly index: string;
}

/** Commits `texts` and then `later` at `root`, and indexes one of the two. It moves the process there, and returns the commit. */
export async function indexedAt(
  root: string,
  index: string,
  texts: Record<string, string>,
  later: Record<string, string>,
): Promise<string> {
  const commit = async (message: string): Promise<void> => {
    await git(root, 'add', '-A');
    await git(root, ...DEV, 'commit', '--quiet', '-m', message);
  };
  await written(root, texts);
  await git(root, 'init', '--quiet', '--initial-branch', 'main');
  await commit('start');
  process.chdir(root);
  if (index === 'old') await indexOutput({ cwd: root });
  await written(root, later);
  await commit('later');
  if (index === 'current') await indexOutput({ cwd: root });
  if (index === 'old') await blockIndexUpdate(root);
  return git(root, 'rev-parse', 'HEAD');
}

/** Writes the record that a run of the suite `unit` at `commit` left. */
export async function recordedAt(
  root: string,
  commit: string,
  tests: Coverage['tests'],
  modules: Coverage['modules'],
): Promise<void> {
  await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: [...tests].sort((one, other) => codeUnitOrder(one.file, other.file)),
    modules,
  });
}

/** A test file as a run records it, with the functions it entered in each module that it loaded. */
export interface Ran {
  readonly test: Coverage['tests'][number];
  readonly entered: Readonly<Record<string, readonly string[]>>;
  /** Another test had loaded those modules, so this one entered no root of them. */
  readonly loadedBefore?: boolean;
}

/**
 * What a run at `commit` leaves to land: its tests, and each module they loaded, cut into regions
 * from the text on disk as a runner's seam cuts it. A test that loaded a module entered its root.
 */
export function recordOfRun(root: string, commit: string, ran: readonly Ran[]): Coverage {
  const files = [...new Set(ran.flatMap(({ entered }) => Object.keys(entered)))].sort(codeUnitOrder);
  return {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: ran.map(({ test }) => test),
    modules: files.map((file) => {
      const cut = sourceCut(readFileSync(join(root, file), 'utf8'), file, 'presence')!;
      const loaders = ran.filter(({ entered }) => file in entered);
      return {
        file,
        sourceDigest: cut.sourceDigest,
        instrumented: true,
        blocks: cut.rows.map((row) => ({
          ...row,
          testFiles: loaders.filter(({ entered, loadedBefore }) => (row.kind === 'module' ? loadedBefore !== true : entered[file]!.includes(row.name)))
            .map(({ test }) => test.file).sort(codeUnitOrder),
        })),
      };
    }),
  };
}
