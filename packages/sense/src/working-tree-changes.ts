/**
 * Which paths the working tree disagrees with `HEAD` about, as git says.
 *
 * Two readers need the answer: the scan, which re-hashes those paths and takes
 * the rest from the commit (`tree.ts`), and the landing of a run, which names
 * the files a run may have run over (`test-selection/landed-tree.ts`). Both ask here, so both ask in the shape git
 * answers cheaply.
 */

// compass: variance-authority.reach

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { native } from './addon.js';

/** Paths Git confirmed for edits before this question. */
export async function daemonChanges(root: string): Promise<WorkingTreeChanges | undefined> {
  // A Vitest config imports this module before selection. Keep the resolver out of that import.
  const { sourceIndexPath } = await import('./source-index.js');
  return await native()?.daemonChanges?.(sourceIndexPath(root)) ?? undefined;
}

const run = promisify(execFile);

/** Enough for a repository of two hundred thousand paths. */
export const MAX_OUTPUT = 256 * 1024 * 1024;

/** What the working tree disagrees with `HEAD` about. */
export interface WorkingTreeChanges {
  /** Paths whose bytes on disk may differ from the commit's: edited, added, untracked, or the new name of a rename. */
  readonly changed: readonly string[];
  /** Paths the commit names that the working tree no longer holds under that name. */
  readonly gone: readonly string[];
}

/** As many characters of names as one git command line takes here: Windows refuses one past 32,767. */
const NAMES_PER_COMMAND = 16_000;

/**
 * The commands that ask git which of `names` differ from `HEAD`, untracked ones
 * included: it walks those paths alone, never the whole tree. Names go as they
 * are spelled, never as patterns, and `options` go to each command.
 */
export function* statusWithin(names: readonly string[], options: readonly string[] = []): Generator<readonly string[]> {
  // bound: the names, in command lines of at most NAMES_PER_COMMAND characters
  for (let first = 0; first < names.length; ) {
    let last = first;
    for (let length = 0; last < names.length && (last === first || length + names[last]!.length + 1 <= NAMES_PER_COMMAND); last += 1) length += names[last]!.length + 1;
    yield [...EVERY_PATH, ...options, '--', ...names.slice(first, last)];
    first = last;
  }
}

const EVERY_PATH = ['--no-optional-locks', '--literal-pathspecs', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'];

/**
 * The tracked files of the checkout at `root` whose size or times are not what git's index holds, read from the disk
 * for every one of them. `undefined` when git cannot answer. A file rewritten with the bytes it had is among them.
 */
export async function statChanges(root: string): Promise<readonly string[] | undefined> {
  try {
    const { stdout } = await run('git', ['--no-optional-locks', 'diff-files', '--name-only', '-z', '--ignore-submodules=dirty'], { cwd: root, maxBuffer: MAX_OUTPUT });
    return stdout.includes('\uFFFD') ? undefined : stdout.split('\0').filter((path) => path !== '');
  } catch {
    return undefined;
  }
}

/**
 * The paths under `root` that differ from `HEAD` in the working tree or the
 * index, untracked ones git does not ignore included, spelled from `root`.
 * `undefined` when git cannot answer.
 *
 * `prefix` is where `root` sits below the top of its checkout, as
 * `rev-parse --show-prefix` spells it. Porcelain status names every path from
 * that top wherever it runs, so each one is cut to `root`, and one beside
 * `root` is dropped: a rename across `root` is a deletion or an addition on
 * `root`'s side.
 *
 * Nothing is passed for `core.fsmonitor` or `core.untrackedCache`. Both are
 * the repository's to configure and both are what make this call cheap on a
 * large checkout; an override here would quietly cost a user who turned them on
 * the whole saving, and turning them on from here would start a daemon nobody
 * asked for. What is chosen here is the shape of the question, in
 * [`untrackedQuestion`](#untrackedquestion).
 */
export async function workingTreeChanges(root: string, prefix: string): Promise<WorkingTreeChanges | undefined> {
  const args = ['status', '--porcelain=v1', '-z', ...untrackedQuestion(prefix, await untrackedSettings(root))];
  let status: string;
  try {
    ({ stdout: status } = await run('git', args, { cwd: root, maxBuffer: MAX_OUTPUT }));
  } catch {
    return undefined;
  }

  const { changed, gone, folders: collapsed } = statusOf(status, prefix);
  if (collapsed.length > 0) {
    // Only the directories git collapsed are walked, and the walk is git's, so
    // the ignore rules are the ones `status` applied. Unanswered, the files under
    // them are unknown, and git has not answered.
    let listed: string;
    try {
      ({ stdout: listed } = await run(
        'git',
        ['--literal-pathspecs', 'ls-files', '-z', '--others', '--exclude-standard', '--', ...collapsed],
        { cwd: root, maxBuffer: MAX_OUTPUT },
      ));
    } catch {
      return undefined;
    }
    for (const path of listed.split('\0')) if (path !== '' && !path.endsWith('/')) changed.add(path);
  }

  return differing(changed, gone);
}

/**
 * Which of `names`, or of every path where it is `null`, differ from `HEAD` at
 * the top of a checkout, each once, so another process can stage exactly these.
 * `undefined` where git fails, and for a repository inside this one that is no
 * submodule: a commit in it is no edit here.
 */
export async function stageableChanges(root: string, names: readonly string[] | null): Promise<WorkingTreeChanges | undefined> {
  // Git may return no status for a path inside a gitlink whose commit moved.
  if (names?.some((path) => insideRepository(root, path))) return undefined;
  const submodules = ['--ignore-submodules=none'];
  let status = '';
  try {
    for (const command of names === null ? [[...EVERY_PATH, ...submodules]] : statusWithin(names, submodules)) {
      status += (await run('git', [...command], { cwd: root, maxBuffer: MAX_OUTPUT })).stdout;
    }
  } catch {
    return undefined;
  }

  const { changed, gone, folders } = statusOf(status, '');
  // Every untracked file is listed, so a folder is a repository of its own.
  return folders.length > 0 ? undefined : differing(changed, gone);
}

/** Porcelain v1 `status` with NUL ends, its paths cut to `prefix`. A path named twice is held once. */
function statusOf(status: string, prefix: string): { readonly changed: Set<string>; readonly gone: Set<string>; readonly folders: string[] } {
  const changed = new Set<string>();
  const gone = new Set<string>();
  const folders: string[] = [];
  const fields = status.split('\0');

  for (let at = 0; at < fields.length; at += 1) {
    const entry = fields[at]!;
    if (entry.length < 4) continue;

    const codes = entry.slice(0, 2);

    // A rename carries its old path as the next field, and that path is gone.
    if (codes.includes('R')) {
      const from = fields[at + 1];
      if (from?.startsWith(prefix) === true) gone.add(from.slice(prefix.length));
      at += 1;
    }

    // Collapsed by `normal`, the root itself, or a directory above it, is one
    // untracked line, and every file under the root is untracked.
    if (codes === '??' && entry.endsWith('/') && prefix.startsWith(entry.slice(3))) {
      folders.push('.');
      continue;
    }

    // Asked of the whole checkout, status names paths beside the root too. A
    // rename across the root is the deletion or the addition on the root's side.
    if (!entry.startsWith(prefix, 3)) continue;
    const path = entry.slice(3 + prefix.length);

    if (codes.includes('D')) gone.add(path);
    // A directory git did not descend: untracked, collapsed by
    // `--untracked-files=normal`, or a repository of its own. It has no blob,
    // and one in the batch fails `hash-object` for every file.
    else if (path.endsWith('/')) {
      if (codes === '??') folders.push(path);
    } else changed.add(path);
  }
  return { changed, gone, folders };
}

/** A file deleted from the index and still on disk, or there again, is named as both, and it is not gone. */
function differing(changed: ReadonlySet<string>, gone: ReadonlySet<string>): WorkingTreeChanges {
  return { changed: [...changed], gone: [...gone].filter((path) => !changed.has(path)) };
}

function insideRepository(root: string, path: string): boolean {
  for (let end = path.indexOf('/'); end > 0; end = path.indexOf('/', end + 1)) {
    if (existsSync(join(root, path.slice(0, end), '.git'))) return true;
  }
  return false;
}

/** What the repository configures about its untracked files, as `git config` reads it. */
export interface UntrackedSettings {
  /** Whether git keeps an untracked cache: `core.untrackedCache`, or `feature.manyFiles` when that is unset. */
  readonly cached: boolean;
  /** `status.showUntrackedFiles`: the one mode the cache is kept for. */
  readonly mode: 'all' | 'no' | 'normal';
}

const SETTINGS = '^(core\\.untrackedcache|feature\\.manyfiles|status\\.showuntrackedfiles)$';

/** The three settings, read in one call; none set is git's default, and so is a git that cannot answer. */
export async function untrackedSettings(root: string): Promise<UntrackedSettings> {
  let listed = '';
  try {
    ({ stdout: listed } = await run('git', ['config', '-z', '--get-regexp', SETTINGS], { cwd: root }));
  } catch {
    // Exit 1 is nothing set, which is every default.
  }
  return settingsOf(listed);
}

/**
 * `git config -z --get-regexp` output as the settings it names.
 *
 * Each entry is `key\nvalue`, or the key alone for a setting written with no
 * value, which git reads as true. Read in order, so a later file wins over an
 * earlier one, as git reads it.
 */
export function settingsOf(listed: string): UntrackedSettings {
  let cache: boolean | undefined;
  let manyFiles = false;
  let mode: UntrackedSettings['mode'] = 'normal';
  for (const entry of listed.split('\0')) {
    if (entry === '') continue;
    const newline = entry.indexOf('\n');
    const key = newline === -1 ? entry : entry.slice(0, newline);
    const value = newline === -1 ? 'true' : entry.slice(newline + 1).toLowerCase();
    if (key === 'core.untrackedcache') cache = TRUE.has(value);
    else if (key === 'feature.manyfiles') manyFiles = TRUE.has(value);
    else if (key === 'status.showuntrackedfiles') mode = value === 'all' ? 'all' : FALSE.has(value) ? 'no' : 'normal';
  }
  return { cached: cache ?? manyFiles, mode };
}

const TRUE = new Set(['true', 'yes', 'on', '1']);
const FALSE = new Set(['false', 'no', 'off', '0', '']);

/**
 * How `status` is asked for the untracked files below `prefix`.
 *
 * Git answers from its untracked cache only in the mode the repository
 * configures, and only with no pathspec; asked any other way it walks every
 * directory again. On a checkout of 812,428 paths configured for `all`,
 * `--untracked-files=normal` walked all 185,251 directories in 12.7–16.9 s
 * where the configured mode took 1.05 s, and `-- .` below the top took
 * 4.2–5.2 s where the whole checkout took 1.2–2.0 s. So where git keeps the
 * cache, the whole checkout is asked in its configured mode and the caller
 * drops what lies beside the root. Where it does not, or the mode is `no`,
 * nothing is cached, and the pathspec is what keeps the walk to the root.
 */
export function untrackedQuestion(prefix: string, settings: UntrackedSettings): readonly string[] {
  if (settings.cached && settings.mode !== 'no') return [`--untracked-files=${settings.mode}`];
  return prefix === '' ? ['--untracked-files=normal'] : ['--untracked-files=all', '--', '.'];
}
