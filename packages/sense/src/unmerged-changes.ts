/**
 * What other work active within a window changed — the worktrees on this
 * machine and the remote branches a fetch moved — set beside the change in this checkout, or beside the files and lines an
 * asker names before it edits them: the files both touched, and the lines both
 * touched, in the numbers of this checkout's merge base with the mainline.
 *
 * Git owns every answer. Each change is its diff from its own merge base with
 * the mainline, a worktree's read to its files on disk, so uncommitted work
 * counts. Another change's lines are carried to this change's base through
 * `changeInRecord`, the reading `covering --since` places a change in a
 * record's numbers with: two branches cut at different points of the mainline
 * still meet on the line the mainline moved. A change is read as `covering
 * --since` reads it: under the same configuration, and an untracked file through
 * the same `git diff --no-index` from nothing. Nothing here writes: diffs are read through
 * plumbing, which leaves every index as it was.
 */

// compass: variance-authority.reach

import { realpathSync } from 'node:fs';
import { DIFF_LINES, gitRead as git } from './git-plain.js';
import { WORKTREE_LIST, worktreeList } from './worktree-list.js';
import { gapAfter, type LineRange } from './test-selection/diff-lines.js';
import { newFileDiff, newFileShown } from './new-file-diff.js';
import { editLines } from './test-selection/edit-lines.js';
import { firstAt } from './test-selection/first-at.js';
import { changeInRecord, changeReadOf, type ChangeRead, type Hunk } from './test-selection/placed.js';
import { editsWithin, gitDirectoryOf, pushedCopies, remoteBranches, worktreeMoved } from './active-work.js';
import { readChangeNames, type ChangeNamed } from './unmerged-reads.js';
import { sharingOf, together, type BranchPlace, type Sharing, type UnmergedPlace } from './unmerged-sharing.js';

/** The window work is read within, and what it left out. */
export interface ActiveWindow {
  /** Work that moved at or after this time, in milliseconds, is read. */
  readonly since: number;
  /** Worktrees and remote branches that did not move within it, left unread. */
  readonly idle: number;
  /** When this clone last fetched, in milliseconds: a remote branch is seen only as fresh as that. */
  readonly fetched?: number;
  /** Why no remote branch was read, when none could be. */
  readonly branchesUnread?: string;
  /** Remote branches whose ref has no log, as a clone writes them before any fetch: not dated, so not read. */
  readonly undated: number;
}

/**
 * One change read from git by name: its merge base with the mainline and the
 * files it names. Its lines are read only for the files another change shares,
 * when it is set beside one.
 */
interface ReadChange {
  readonly base: string;
  /** Read in the worktree at this path, or at the commit `head` when absent. */
  readonly at?: string;
  /** The worktree's untracked files, read as additions, by their path from its top level. */
  readonly untracked?: readonly string[];
  readonly head: string;
  /**
   * The files git names, each one whose bytes, mode or presence differ from
   * `base`: a file whose stat alone moved is not one.
   */
  readonly named: ReadonlySet<string>;
}

/** The asked change: read whole, lines and all, for every other change is set beside it. */
interface AskedChange extends ReadChange, ChangeRead {}

/** A file an asker plans to change, and the lines of it, as its checkout holds them, when it names some. */
export interface PlannedPlace {
  readonly file: string;
  readonly lines?: LineRange;
}

/** The answer: what the asked change is, and every other change that shares something with it. */
export interface UnmergedChanges {
  readonly mainline: string;
  readonly base: string;
  /** The files compared: those named when the asker named some, and this checkout's changed files when it did not. */
  readonly files: number;
  /** Whether the asked side is the files the asker named or this checkout's diff. */
  readonly asked: 'named' | 'diff';
  readonly sharing: readonly Sharing[];
  /** Other changes read that share nothing with the asked one. */
  readonly apart: number;
  /** Worktrees and remote branches that could not be read, by path or ref. */
  readonly unread: readonly string[];
  readonly window: ActiveWindow;
}

/**
 * Plumbing, not `git diff`: the porcelain writes the index it refreshed against
 * the working tree whatever `GIT_OPTIONAL_LOCKS` says, and `diff-index` reads
 * the files without writing anything. A file whose stat alone moved is no change.
 * From `base` to the working tree of the checkout git runs in.
 */
const toFiles = (base: string): readonly string[] => ['diff-index', ...DIFF_LINES, base];

/** From `base` to the commit `head`. */
const toCommit = (base: string, head: string): readonly string[] => ['diff-tree', '-r', ...DIFF_LINES, base, head];

/** The files `files` names, each a path and never a pattern, for a read that takes pathspecs. */
const only = (files: readonly string[]): readonly string[] => ['--', ...files];

/** Git's options, before the command, that read every pathspec as a path. */
const LITERAL = ['--literal-pathspecs'];

const named = (listed: string): readonly string[] => listed.split('\0').filter((file) => file !== '');

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** The worktrees git lists, bare ones apart, each with whether its directory is gone. */
function worktreesOf(root: string): readonly { readonly path: string; readonly head: string; readonly branch?: string; readonly gone: boolean }[] {
  return worktreeList(git(root, WORKTREE_LIST)).flatMap(({ path, head, branch, bare, prunable }) =>
    bare || head === undefined ? [] : [{ path, head, ...(branch === undefined ? {} : { branch }), gone: prunable }]);
}

/**
 * Where `head` parts from the mainline, or undefined when they share no history
 * or git cannot read it: another worktree's failure is named, not thrown, which
 * which a reader that refuses the run would not do.
 */
function mergeBase(at: string, head: string, mainline: string): string | undefined {
  try {
    return git(at, ['merge-base', head, mainline]).trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * An untracked file's diff from nothing, as `diffSince` asks git for it.
 * `--no-index` exits 1 when the sides differ, which they do; anything else —
 * a nested repository, a dangling link — is a file listed with no diff, and
 * `changedLines` charges it by name.
 */
function added(path: string, file: string): string {
  try {
    return git(path, newFileDiff(file, ['-U0']));
  } catch (error) {
    const shown = newFileShown(error);
    return shown === undefined || shown === '' ? `diff --git a/${file} b/${file}\n` : shown;
  }
}

/** This checkout, at its top level, and its change. */
interface Mine {
  readonly here: string;
  readonly change: AskedChange;
}

/** The checkout at `root` and its change from `mainline`, read once for every reading that sets work beside it. */
function mineOf(root: string, mainline: string): Mine {
  const here = real(git(root, ['rev-parse', '--show-toplevel']).trim());
  const change = askedChange(here, git(here, ['rev-parse', 'HEAD']).trim(), mainline);
  if (change === undefined) throw new Error(`\`${mainline}\` and this checkout's HEAD share no history`);
  return { here, change };
}

/** The asked worktree's change, lines and all. */
function askedChange(path: string, head: string, mainline: string): AskedChange | undefined {
  const base = mergeBase(path, head, mainline);
  if (base === undefined) return undefined;
  // bound: the change's own new files — ignored files are excluded, so what is left is what the change adds
  const untracked = named(git(path, ['ls-files', '--others', '--exclude-standard', '--full-name', '-z']));
  const diff = [git(path, toFiles(base)), ...untracked.map((file) => added(path, file))].join('\n');
  const read = changeReadOf(diff);
  return { base, at: path, head, untracked, named: new Set(read.lines.keys()), ...read };
}

/**
 * The change's lines in `files`, from `from`: its own base when absent. An
 * untracked file `from` already holds is no addition from there and is left
 * out. Nothing is read when `files` names none of the change's files.
 */
function diffOf(root: string, change: ReadChange, files: ReadonlySet<string>, from = change.base, held: ReadonlySet<string> = new Set()): string {
  const untracked = new Set((change.untracked ?? []).filter((file) => files.has(file)));
  const tracked = [...files].filter((file) => change.named.has(file) && !untracked.has(file));
  if (change.at === undefined) return tracked.length === 0 ? '' : git(root, [...LITERAL, ...toCommit(from, change.head), ...only(tracked)]);
  const at = change.at;
  // bound: the files both changes touch, named as pathspecs
  return [...(tracked.length === 0 ? [] : [git(at, [...LITERAL, ...toFiles(from), ...only(tracked)])]), ...[...untracked].filter((file) => !held.has(file)).map((file) => added(at, file))].join('\n');
}

/** The change's own reading of `files`: the files git still lists once their contents are read, and their lines. */
function ownRead(root: string, change: ReadChange, files: ReadonlySet<string>): ChangeRead {
  return changeReadOf(diffOf(root, change, files));
}


/** The same change read the other way: from the checkout's files back to its base. */
const inverse = (hunks: readonly Hunk[]): readonly Hunk[] =>
  hunks.map(({ oldStart, oldCount, newStart, newCount }) => ({ oldStart: newStart, oldCount: newCount, newStart: oldStart, newCount: oldCount }));

/**
 * Named lines, read as the checkout holds them, in its base's numbers: carried
 * back through the checkout's own change to the file. Lines the change only
 * inserted stand after the base line they follow, beside the lines it kept. A file named with no lines
 * compares by name alone.
 */
function plannedAt(planned: readonly PlannedPlace[], mine: AskedChange): ReadonlyMap<string, readonly LineRange[]> {
  const out = new Map<string, LineRange[]>();
  const backs = new Map<string, readonly Hunk[]>();
  for (const { file, lines } of planned) {
    const ranges = out.get(file) ?? [];
    out.set(file, ranges);
    if (lines === undefined) continue;
    const back = backs.get(file) ?? inverse(mine.hunks.get(file) ?? []);
    backs.set(file, back);
    const placed = editLines(back).place({ startLine: lines.start, endLine: lines.end });
    if (placed !== undefined) ranges.push({ start: placed.lines.startLine, end: placed.lines.endLine });
    ranges.push(...written(back, lines));
  }
  return out;
}

/** Where in the base a change inserted the lines of `range`: after the line its insertion follows. */
function written(back: readonly Hunk[], range: LineRange): readonly LineRange[] {
  const out: LineRange[] = [];
  // Git lists hunks in order, so those on the range stand together.
  for (let at = firstAt(back.length, (hunk) => back[hunk]!.oldStart + back[hunk]!.oldCount - 1 >= range.start); at < back.length && back[at]!.oldStart <= range.end; at += 1) {
    if (back[at]!.newCount === 0) out.push(gapAfter(back[at]!.newStart));
  }
  return out;
}

/**
 * The other change's files among `files`, once read, and their lines in
 * `base`'s numbers: its own when it stands on `base`, carried there when it
 * does not. Every file it lists stays, as `changeInRecord` keeps it.
 */
function linesAt(root: string, other: ReadChange, base: string, both: ReadonlySet<string>): { readonly theirs: ReadonlySet<string>; readonly carried: ReadonlyMap<string, readonly LineRange[]> } {
  const own = ownRead(root, other, both);
  // The names read settled which files are shared; the lines read only places them. A shared file with no lines compares by name.
  if (other.base === base) return { theirs: both, carried: own.lines };
  // An untracked file `base` already holds is no addition from there, and has no lines to carry: it is shared by name.
  const untracked = (other.untracked ?? []).filter((file) => both.has(file));
  // bound: the worktree's untracked files both changes touch, named as pathspecs
  const held = new Set(other.at === undefined || untracked.length === 0 ? [] : named(git(other.at, [...LITERAL, 'ls-tree', '--name-only', '-z', base, ...only(untracked)])));
  // The diff from `base` to the other change's tree, read where that tree is.
  const carried = new Map(changeInRecord(diffOf(root, other, both, base, held), own));
  for (const file of held) carried.delete(file);
  return { theirs: both, carried };
}

/**
 * The other change's files that `mine` also touches, and their lines carried
 * to `mine`'s base. Only the files both name are read: a change that shares
 * none has no line read.
 */
function readAgainst(root: string, mine: AskedChange, change: ReadChange): { readonly theirs: ReadonlySet<string>; readonly carried?: ReadonlyMap<string, readonly LineRange[]> } {
  const both = new Set([...mine.lines.keys()].filter((file) => change.named.has(file)));
  if (both.size === 0) return { theirs: both };
  return linesAt(root, change, mine.base, both);
}

/** A remote branch's commit as read by name; undefined when git could not read it against the mainline. */
function commitRead(head: string, names: ChangeNamed): ReadChange | undefined {
  if (!names.held || names.base === undefined || names.base === null || names.unread) return undefined;
  return { base: names.base, head, named: new Set(names.files) };
}

/** One place a change was seen, and its change as read there. */
interface Reading {
  readonly place: UnmergedPlace;
  readonly change: ReadChange;
}

interface Candidate extends Reading {
  /**
   * The remote branches that are this worktree's branch, each read on its own
   * commit: the worktree may have moved past what it pushed, or undone part of it.
   */
  readonly pushed: Reading[];
}

/** Whether a branch name is the mainline's: the local branch `mainline` resolves to, or a remote's copy of it. */
function mainlineBranch(root: string, mainline: string): (branch: string) => boolean {
  const named = git(root, ['rev-parse', '--symbolic-full-name', mainline]).trim();
  // `refs/remotes/origin/HEAD` names a branch through a symbolic ref; anything else is that ref.
  let full = named;
  try {
    full = git(root, ['symbolic-ref', '--quiet', named]).trim();
  } catch {
    // Not a symbolic ref: `named` is the branch.
  }
  const remotes = git(root, ['remote']).split('\n').filter((remote) => remote !== '');
  return (branch) => full === `refs/heads/${branch}` || remotes.some((remote) => full === `refs/remotes/${remote}/${branch}`);
}

/** Whether the clone at `root` holds `commit`. */
export function holdsCommit(root: string, commit: string): boolean {
  try {
    git(root, ['cat-file', '-e', `${commit}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Every other worktree of the repository at `root`, and every remote branch,
 * that moved at or after `since`, in milliseconds, set beside the change in
 * the checkout at `root`, or beside the `planned` places when any are named. A
 * remote branch that is a worktree's branch is that worktree's change, seen
 * twice; one that is this checkout's is this change. `mainline` is a ref git
 * reads, such as `refs/remotes/origin/HEAD`. With nothing named and nothing
 * changed there is nothing to compare, and no other change is read.
 */
export function unmergedChanges(root: string, mainline: string, since: number, planned: readonly PlannedPlace[] = []): UnmergedChanges {
  const own = mineOf(root, mainline);
  const { here, change: changed } = own;
  const asked = planned.length > 0 ? 'named' : 'diff';
  const mine = asked === 'named' ? { ...changed, lines: plannedAt(planned, changed) } : changed;
  if (mine.lines.size === 0) return { mainline, base: mine.base, files: 0, asked, sharing: [], apart: 0, unread: [], window: { since, idle: 0, undated: 0 } };

  const { candidates, own: itself, unread, window } = candidatesOf(own, mainline, since, new Set(mine.lines.keys()), [...mine.lines.keys()]);
  const sharing: Sharing[] = [];
  let apart = 0;
  for (const candidate of candidates) {
    if (candidate === itself) continue;
    const readings = [candidate, ...candidate.pushed].filter(({ change }) => change.named.size > 0);
    if (readings.length === 0) continue;
    const shared: Sharing[] = [];
    for (const { place, change } of readings) {
      const against = readAgainst(here, mine, change);
      const one = sharingOf(mine.lines, [place], against.theirs, against.carried);
      if (one !== undefined) shared.push(one);
    }
    // Each place is named with what its own reading shares: places of one change that share the same are named together.
    if (shared.length === 0) apart += 1;
    else sharing.push(...together(shared));
  }
  return { mainline, base: mine.base, files: mine.lines.size, asked, sharing, apart, unread, window };
}

/**
 * Every change of the repository at `here`, whose commit is `head`, that moved
 * at or after `since`: each worktree's, with the remote branch that is its
 * branch, and each remote branch that is none's. This checkout's change,
 * `mine`, is `own` among them, whatever its age, with the remote branches that
 * are its own. `within`, when given, is the only files a worktree's untracked
 * ones are looked for among. A worktree whose git files are older than `since`
 * is asked about `scope` alone, and read only when it holds an edit there
 * written since. The mainline's own branches are no change.
 */
function candidatesOf(mine: Mine, mainline: string, since: number, within: ReadonlySet<string> | undefined, scope: readonly string[]): { readonly candidates: Iterable<Candidate>; readonly own: Candidate; readonly unread: readonly string[]; readonly window: ActiveWindow } {
  const { here } = mine;
  const trees = worktreesOf(here);
  const ownBranch = trees.find((tree) => real(tree.path) === here)?.branch;
  const isMainline = mainlineBranch(here, mainline);
  const own: Candidate = { place: { kind: 'worktree', path: here, ...(ownBranch === undefined ? {} : { branch: ownBranch }) }, change: mine.change, pushed: [] };
  const byHead = new Map<string, Candidate>([[mine.change.head, own]]);
  const byBranch = new Map<string, Candidate>(ownBranch === undefined ? [] : [[ownBranch, own]]);
  const unread: string[] = [];
  const others = trees.filter((tree) => real(tree.path) !== here);
  unread.push(...others.filter(({ gone }) => gone).map(({ path }) => path));
  const present = others.filter(({ gone }) => !gone);
  // Another worktree is read whole when its git files moved within the window, or cannot be dated, so that its reading names it;
  // one whose git files are older is asked only about `scope`, and read when one of those files it holds was written within the window.
  const read = present.filter((tree) => (worktreeMoved(tree.path) ?? since) >= since || (worktreeMoved(tree.path, editsWithin(tree.path, scope)) ?? since) >= since);
  const branches = remoteBranches(here, since, trees.map((tree) => gitDirectoryOf(tree.path)), isMainline);
  const moved = branches.moved;
  const reading = readChangeNames(read.map((tree) => ({ at: tree.path, head: tree.head, worktree: true })), mainline, within);
  const named = readChangeNames(moved.map((branch) => ({ at: here, head: branch.head, worktree: false })), mainline).take();
  reading.take().forEach((names, at) => {
    const tree = read[at]!;
    // Its index or objects git cannot read, or no history in common with the mainline: the others still answer.
    if (names.base === undefined || names.base === null || names.unread) {
      unread.push(tree.path);
      return;
    }
    const change: ReadChange = { base: names.base, at: tree.path, head: tree.head, untracked: names.untracked, named: new Set([...names.files, ...names.untracked]) };
    const candidate: Candidate = { place: { kind: 'worktree', path: tree.path, ...(tree.branch === undefined ? {} : { branch: tree.branch }) }, change, pushed: [] };
    // Each worktree holds its own change, edits included: a second one on the same commit is keyed by its path.
    byHead.set(byHead.has(tree.head) ? `${tree.head} ${tree.path}` : tree.head, candidate);
    if (tree.branch !== undefined) byBranch.set(tree.branch, candidate);
  });
  const copies = pushedCopies(here);
  moved.forEach((branch, at) => {
    // A remote branch is a worktree's change when git pushes that worktree's branch to it, then or earlier, and otherwise when it points at that worktree's commit.
    const local = copies.get(`refs/remotes/${branch.ref}`);
    const onBranch = local === undefined ? undefined : byBranch.get(local);
    const change = commitRead(branch.head, named[at]!);
    if (change === undefined) {
      unread.push(branch.ref);
      return;
    }
    const place: BranchPlace = { kind: 'branch', ref: branch.ref, branch: branch.branch };
    const seen = onBranch ?? byHead.get(branch.head);
    if (seen === undefined) byHead.set(branch.head, { place, change, pushed: [] });
    else seen.pushed.push({ place, change });
  });
  const window: ActiveWindow = {
    since,
    idle: present.length - read.length + branches.idle,
    ...(branches.fetched === undefined ? {} : { fetched: branches.fetched }),
    ...(branches.unread === undefined ? {} : { branchesUnread: branches.unread }),
    undated: branches.undated,
  };
  return { candidates: byHead.values(), own, unread, window };
}

/** One change of the window: every place it was seen in, and the files it changes from where it left the mainline, as git spells them. */
export interface UnmergedChange {
  readonly places: readonly UnmergedPlace[];
  /** Whether it is the change of the checkout that asked. */
  readonly here: boolean;
  readonly files: readonly string[];
}

/** Every change of a repository that moved within the window, and what of them could not be read; none when this checkout changes nothing. */
export type UnmergedWork =
  | (Pick<UnmergedChanges, 'unread' | 'window'> & { readonly changes: readonly UnmergedChange[] })
  | { readonly unchanged: true };

/**
 * Every change {@link unmergedChanges} would set beside one, this checkout's
 * among them, and none set beside another. A change seen in a worktree and on
 * its remote branch is one change, of the files either holds. What this
 * checkout changes, and what `around` adds to it, such as the folders that
 * hold those files, is all a worktree quiet in the window is asked about. A
 * checkout that changes nothing has nothing to set work beside, and nothing is
 * read.
 */
export function unmergedWork(root: string, mainline: string, since: number, around: (files: readonly string[]) => readonly string[]): UnmergedWork {
  const mine = mineOf(root, mainline);
  if (mine.change.lines.size === 0) return { unchanged: true };
  const here = mine.here;
  const { candidates, unread, window } = candidatesOf(mine, mainline, since, undefined, around([...mine.change.lines.keys()]));
  const changes: UnmergedChange[] = [];
  for (const candidate of candidates) {
    const readings = [candidate, ...candidate.pushed];
    const files = new Set(readings.flatMap(({ change }) => [...change.named]));
    const places = readings.map(({ place }) => place);
    if (files.size > 0) changes.push({ places, here: places.some((place) => place.kind === 'worktree' && real(place.path) === here), files: [...files].sort() });
  }
  return { changes, unread, window };
}
