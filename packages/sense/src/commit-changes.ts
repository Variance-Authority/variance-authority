/**
 * Which paths Git shows for a commit, from the history its reader asks for.
 *
 * Git owns the history, so nothing here is stored: a question about what
 * changed together reads the log it asks about. A merge is one change, compared
 * with its first parent, and the commits it brought in are not read again: the
 * line is what landed, in the order it landed. Renames are not followed, so a
 * moved file is two paths, each in the place a reader would look. Paths are
 * spelled from `root`, which may stand below the top of the repository, and
 * what a commit touched outside it is not read.
 */

// compass: variance-authority.reach

import { gitRead as git } from './git-plain.js';

/** One commit on the line, and the paths it touched, from the root of the checkout. */
export interface CommitChange {
  readonly commit: string;
  readonly author: string;
  /** Its subject line, as `git log` prints `%s`. */
  readonly subject: string;
  /** Whether it has a parent. A root, or a shallow clone's oldest, diffs as the whole tree. */
  readonly compared: boolean;
  readonly files: readonly string[];
}

/** The line since a date, and whether the clone holds less of it than the remote does. */
export interface CommitChanges {
  readonly commits: readonly CommitChange[];
  readonly shallow: boolean;
}

/** Around a commit's fields: a name holds no control character git would print. */
const FIELD = '\u0001';

/** A commit's token, whole: a path may hold the character, and only a NUL ends one. */
const HEADER = new RegExp(`^${FIELD}([0-9a-f]{40,64})${FIELD}([^${FIELD}]*)${FIELD}([0-9a-f ]*)${FIELD}([^${FIELD}]*)${FIELD}$`, 'u');

/** `-z` ends the format and each path with a NUL, and puts a newline before a commit's first path. */
function commitsIn(log: string): readonly CommitChange[] {
  const commits: (CommitChange & { readonly files: string[] })[] = [];
  for (const token of log.split('\0')) {
    const header = HEADER.exec(token);
    if (header !== null) {
      commits.push({ commit: header[1]!, author: header[2]!, subject: header[4]!, compared: header[3] !== '', files: [] });
    } else if (token !== '') {
      const { files } = commits.at(-1)!;
      files.push(files.length === 0 ? token.replace(/^\n/u, '') : token);
    }
  }
  return commits;
}

/** The commits the revisions name, with paths compared against each first parent. */
function changesOf(root: string, revisions: readonly string[], paths: readonly string[] = []): readonly CommitChange[] {
  return commitsIn(git(root, [
    '--literal-pathspecs', 'log', '-z', '--no-show-signature', '--diff-merges=first-parent', '--no-renames', '--name-only', '--relative',
    `--format=${FIELD}%H${FIELD}%an${FIELD}%P${FIELD}%s${FIELD}`, ...revisions, '--', ...paths,
  ]));
}

/** Whether the clone at `root` may hold only the end of its history. */
export function shallow(root: string): boolean {
  return git(root, ['rev-parse', '--is-shallow-repository']).trim() !== 'false';
}

/**
 * The commits on `line`'s first-parent line committed on or after `after`, a
 * `YYYY-MM-DD` read as midnight UTC, newest first. Git left to read the bare
 * date takes the time of day it is now. The date filters the whole line rather
 * than ending the walk, so a commit dated before the window does not hide its
 * ancestors inside it; that takes git 2.37. `paths`, when given, keeps the commits
 * that touched one of them, and each commit's files are those paths' alone.
 */
export function firstParentChanges(root: string, after: string, line = 'HEAD', paths: readonly string[] = []): CommitChanges {
  const commits = changesOf(root, ['--first-parent', `--since-as-filter=${after}T00:00:00Z`, line], paths);
  return { commits, shallow: shallow(root) };
}

/** The commits on `to`'s first-parent line that `from` does not hold, newest first: what landed between the two. */
export function firstParentChangesBetween(root: string, from: string, to: string): readonly CommitChange[] {
  return changesOf(root, ['--first-parent', `${from}..${to}`]);
}

/** Paths changed by conventional fix commits at or after the window's UTC date. */
export function recentFixes(root: string, after: string): { files: string[]; complete: boolean } {
  const fixes = '^fix([(][^)]*[)])?!?:';
  const commits = changesOf(root, [`--since-as-filter=${after}T00:00:00Z`, '--extended-regexp', '--grep=' + fixes, 'HEAD']);
  const subject = new RegExp(fixes, 'u');
  const complete = !shallow(root);
  const files = commits.filter((commit) => (complete || commit.compared) && subject.test(commit.subject)).flatMap((commit) => commit.files);
  return { files: [...new Set(files)], complete };
}
