// compass: variance-authority.reach
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { native, nativeRefusal } from './addon.js';

/**
 * Git's option, before the command, that prints a path as it is: `core.quotePath`
 * writes one with a byte outside ASCII as a C string, and a reader given
 * `"src/caf\303\251.ts"` matches it against nothing.
 */
export const GIT_PLAIN: readonly string[] = ['-c', 'core.quotePath=false'];

/**
 * Git's options for a plain patch of changed lines alone, the hunks
 * `changeReadOf` and `changeInRecord` read, as the addon reads its own patches.
 */
export function patchOptions(): readonly string[] {
  const addon = native();
  if (addon?.patchOptions === undefined) {
    throw new Error(`a patch is read as the native addon reads one, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.patchOptions();
}

/**
 * Git's arguments for the patch, under {@link patchOptions}, from commit `from` to the commit or
 * tree `to`, or to the working tree git runs in.
 *
 * Plumbing, not `git diff`: the porcelain prints for a person, under that
 * person's `diff.*` settings — other prefixes, near hunks joined, a file order —
 * and writes the index it refreshed whatever `GIT_OPTIONAL_LOCKS` says.
 */
export const diffLines = (from: string, to?: string): readonly string[] =>
  to === undefined ? ['diff-index', ...patchOptions(), from] : ['diff-tree', '-r', ...patchOptions(), from, to];

/**
 * Git's arguments for the files the commits or trees `from` and `to` hold
 * differently, each path ended by a NUL, `how` narrowing them. Plumbing for the
 * reason {@link diffLines} is, so a moved file is named under both its paths
 * unless `how` holds `-M`.
 */
export const diffNames = (from: string, to: string, ...how: readonly string[]): readonly string[] => ['diff-tree', '-r', '--name-only', '-z', ...how, from, to];

/**
 * What git prints, run in `at` under {@link GIT_PLAIN}, taking no optional
 * lock: a read beside the operator's own git never makes theirs wait.
 */
export function gitRead(at: string, args: readonly string[]): string {
  return execFileSync('git', [...GIT_PLAIN, ...args], { ...reading(at), stdio: ['ignore', 'pipe', 'pipe'] });
}

/** {@link gitRead} beside other work: two reads that do not wait for each other. */
export async function gitReading(at: string, args: readonly string[]): Promise<string> {
  return (await promisify(execFile)('git', [...GIT_PLAIN, ...args], reading(at))).stdout;
}

/** How a moved file is named: under its new path alone, or with `movesApart` under the one it left too. */
export interface ChangedNames {
  readonly movesApart?: boolean;
}

/**
 * Files a diff from `base` to the working tree names, from the top level
 * `repository`. Porcelain, unlike {@link diffNames}: `diff-index` also names a
 * file that was only touched, and every reader would take it as changed.
 */
export async function changedFiles(repository: string, base: string, { movesApart = false }: ChangedNames = {}): Promise<readonly string[]> {
  return named(await gitReading(repository, ['diff', '--name-only', '-z', ...(movesApart ? ['--no-renames'] : []), base, '--']));
}

/**
 * Files the working tree holds and no commit does. A diff never lists them,
 * and "uncommitted edits included" is a lie without them: the new module and
 * the edit that imports it arrive together, and only the edit would show.
 */
export async function untrackedFiles(repository: string): Promise<readonly string[]> {
  // bound: the change's own new files — ignored files are excluded, so what is left is what the change adds
  return named(await gitReading(repository, ['ls-files', '--others', '--exclude-standard', '-z']));
}

/** What the working tree changed from `base`, untracked files included, named from the top level `repository`. */
export async function changedAndNew(repository: string, base: string, names: ChangedNames = {}): Promise<readonly string[]> {
  return (await Promise.all([changedFiles(repository, base, names), untrackedFiles(repository)])).flat();
}

const named = (listed: string): readonly string[] => listed.split('\0').filter((file) => file !== '');

function reading(at: string) {
  return { cwd: at, encoding: 'utf8', maxBuffer: Infinity, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } } as const;
}
