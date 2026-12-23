import { execFileSync } from 'node:child_process';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { written } from './select-tested.fixture.js';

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
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  const commit = (message: string): void => {
    git('add', '-A');
    git('-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-m', message);
  };
  await written(root, texts);
  git('init', '--quiet', '--initial-branch', 'main');
  commit('start');
  process.chdir(root);
  if (index === 'old') await indexOutput({ cwd: root });
  await written(root, later);
  commit('later');
  if (index === 'current') await indexOutput({ cwd: root });
  return git('rev-parse', 'HEAD');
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
