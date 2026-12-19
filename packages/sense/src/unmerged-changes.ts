/**
 * What other unmerged work on this machine and in open pull requests changed,
 * set beside the change in this checkout, or beside the files and lines an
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
import { changeInRecord, changeReadOf, placeThrough, type ChangeRead, type Hunk } from './test-selection/placed.js';
import { readChangeNames, type ChangeNamed } from './unmerged-reads.js';
import { sharingOf, together, type FilesOnly, type ProposalPlace, type ProposalWords, type Sharing, type UnmergedPlace } from './unmerged-sharing.js';

/** An open pull request as its host lists it: the commit at its head and the paths it changes. */
export interface ListedPullRequest {
  readonly number: number;
  readonly branch: string;
  /** The commit at its head; absent when the host gave none, as GitLab may: only its files are then compared. */
  readonly head?: string;
  readonly files: readonly string[];
  /** True when the head is on another repository, a fork: its branch name says nothing about a branch here. */
  readonly crossRepository?: boolean;
  /** True when the host listed only part of the files, so `files` may miss some. */
  readonly filesCut?: boolean;
  /** The branch it is to merge into, which the host lists `files` against. */
  readonly base?: string;
  /** How the forge that listed it names it, carried onto its place. */
  readonly words: ProposalWords;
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
  /** Worktrees git lists that could not be read, by path. */
  readonly unread: readonly string[];
  /** Pull requests compared by a file list their host cut short: they may share more than is said. */
  readonly filesCut: readonly ProposalPlace[];
  /** Pull requests compared by a file list against a branch that is not the mainline, with that branch. */
  readonly otherBase: readonly { readonly place: ProposalPlace; readonly base: string }[];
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

/** `path` with its links resolved, as git names a worktree; as given where it cannot be. */
export function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** The worktrees git lists, bare ones apart, each with whether its directory is gone. */
export function worktreesOf(root: string): readonly Worktree[] {
  return worktreeList(git(root, WORKTREE_LIST)).flatMap(({ path, head, branch, bare, prunable }) =>
    bare || head === undefined ? [] : [{ path, head, ...(branch === undefined ? {} : { branch }), gone: prunable }]);
}

/** One worktree git lists: its directory, its commit, its branch when it is on one, and whether its directory is gone. */
export interface Worktree {
  readonly path: string;
  readonly head: string;
  readonly branch?: string;
  readonly gone: boolean;
}

/** A worktree git could read, with the names of its change from where it left the mainline. */
export interface WorktreeRead {
  readonly tree: Worktree;
  readonly base: string;
  readonly names: ChangeNamed;
}

/**
 * The changes of `trees`, each read from where it left `mainline`, started now
 * and taken when asked, so other work runs meanwhile: each worktree git could
 * read, and the path of each it could not, a gone one first. `within` and
 * `scoped` limit the files read, as `readChangeNames` says.
 */
export function readWorktrees(trees: readonly Worktree[], mainline: string, within?: ReadonlySet<string>, scoped = false): { take(): { readonly read: readonly WorktreeRead[]; readonly unread: readonly string[] } } {
  const unread = trees.filter(({ gone }) => gone).map(({ path }) => path);
  const asked = trees.filter(({ gone }) => !gone);
  const reading = readChangeNames(asked.map((tree) => ({ at: tree.path, head: tree.head, worktree: true })), mainline, within, scoped);
  return {
    take() {
      const read: WorktreeRead[] = [];
      reading.take().forEach((names, at) => {
        const tree = asked[at]!;
        // Its index or objects git cannot read, or no history in common with the mainline: the others still answer.
        if (names.base === undefined || names.base === null || names.unread) unread.push(tree.path);
        else read.push({ tree, base: names.base, names });
      });
      return { read, unread };
    },
  };
}

/**
 * Where `head` parts from the mainline, or undefined when they share no history
 * or git cannot read it: another worktree's failure is named, not thrown, which
 * the readers in `since.ts` and `stands.ts`, that refuse the run, do not do.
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
  for (const { file, lines } of planned) {
    const ranges = out.get(file) ?? [];
    out.set(file, ranges);
    if (lines === undefined) continue;
    const back = inverse(mine.hunks.get(file) ?? []);
    const placed = placeThrough(back, { startLine: lines.start, endLine: lines.end });
    if (placed !== undefined) ranges.push({ start: placed.lines.startLine, end: placed.lines.endLine });
    ranges.push(...written(back, lines));
  }
  return out;
}

/** Where in the base a change inserted the lines of `range`: after the line its insertion follows. */
function written(back: readonly Hunk[], range: LineRange): readonly LineRange[] {
  return back.filter((hunk) => hunk.newCount === 0 && hunk.oldStart <= range.end && hunk.oldStart + hunk.oldCount - 1 >= range.start)
    .map((hunk) => gapAfter(hunk.newStart));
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
 * to `mine`'s base, or the host's file list and why it stands in. Only the
 * files both name are read: a change that shares none has no line read.
 */
function readAgainst(root: string, mine: AskedChange, read: Candidate['read'], listed: readonly string[]): { readonly theirs: ReadonlySet<string>; readonly carried?: ReadonlyMap<string, readonly LineRange[]>; readonly filesOnly?: FilesOnly } {
  if ('filesOnly' in read) return { theirs: new Set(listed), filesOnly: read.filesOnly };
  const both = new Set([...mine.lines.keys()].filter((file) => read.change.named.has(file)));
  if (both.size === 0) return { theirs: both };
  return linesAt(root, read.change, mine.base, both);
}

/** A pull request's commit as read by name, or why only its listed files can be. */
function commitRead(head: string, names: ChangeNamed): Candidate['read'] {
  if (!names.held) return { filesOnly: 'head-not-held' };
  if (names.base === undefined || names.base === null || names.unread) return { filesOnly: 'lines-unread' };
  return { change: { base: names.base, head, named: new Set(names.files) } };
}

/** One place a change was seen, and what of it can be read there. */
interface Reading {
  readonly place: UnmergedPlace;
  readonly read: { readonly change: ReadChange } | { readonly filesOnly: FilesOnly };
  /** The pull request as its host lists it, when the place is one. */
  readonly pull?: ListedPullRequest;
}

interface Candidate extends Reading {
  /**
   * The pull requests that joined this change, each read on its own commit and
   * by its own file list: a worktree may have undone part of one, or moved past
   * it, and each stays open.
   */
  readonly pulled: Reading[];
}

/** Whether a branch name is the mainline's: the local branch `mainline` resolves to, or a remote's copy of it. */
function mainlineBranch(root: string, mainline: string): (branch: string) => boolean {
  const full = mainlineRef(root, mainline);
  const remotes = git(root, ['remote']).split('\n').filter((remote) => remote !== '');
  return (branch) => full === `refs/heads/${branch}` || remotes.some((remote) => full === `refs/remotes/${remote}/${branch}`);
}

/** The branch `mainline` names, as a full ref: `refs/remotes/origin/HEAD` names one through a symbolic ref, anything else is that ref. */
export function mainlineRef(root: string, mainline: string): string {
  const named = git(root, ['rev-parse', '--symbolic-full-name', mainline]).trim() || mainline;
  try {
    return git(root, ['symbolic-ref', '--quiet', named]).trim() || named;
  } catch {
    // Not a symbolic ref: `named` is the branch.
    return named;
  }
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
 * Every other worktree of the repository at `root`, and every pull request in
 * `pullRequests`, set beside the change in the checkout at `root`, or beside
 * the `planned` places when any are named. A pull request whose head is a
 * worktree's is that worktree's change, seen twice; one whose head is this
 * checkout's is this change. `mainline` is a ref git reads, such as
 * `refs/remotes/origin/HEAD`. With nothing named and nothing changed there is
 * nothing to compare, and no other change, nor the pull requests, is read.
 */
export function unmergedChanges(root: string, mainline: string, pullRequests: () => readonly ListedPullRequest[], planned: readonly PlannedPlace[] = []): UnmergedChanges {
  const here = real(git(root, ['rev-parse', '--show-toplevel']).trim());
  const head = git(here, ['rev-parse', 'HEAD']).trim();
  const changed = askedChange(here, head, mainline);
  if (changed === undefined) throw new Error(`\`${mainline}\` and this checkout's HEAD share no history`);
  const asked = planned.length > 0 ? 'named' : 'diff';
  const mine = asked === 'named' ? { ...changed, lines: plannedAt(planned, changed) } : changed;
  if (mine.lines.size === 0) return { mainline, base: mine.base, files: 0, asked, sharing: [], apart: 0, unread: [], filesCut: [], otherBase: [] };

  const { candidates, unread } = candidatesOf(here, head, mainline, pullRequests, 'others', new Set(mine.lines.keys()));
  const sharing: Sharing[] = [];
  const filesCut: ProposalPlace[] = [];
  const otherBase: { place: ProposalPlace; base: string }[] = [];
  const isMainline = mainlineBranch(here, mainline);
  let apart = 0;
  for (const candidate of candidates) {
    const readings = [candidate, ...candidate.pulled]
      .filter(({ read }) => !('change' in read) || read.change.named.size > 0);
    if (readings.length === 0) continue;
    const shared: Sharing[] = [];
    for (const reading of readings) {
      const { place, read, pull } = reading;
      const against = readAgainst(here, mine, read, pull?.files ?? []);
      partlyRead(reading, isMainline, filesCut, otherBase);
      const one = sharingOf(mine.lines, [place], against.theirs, against.carried, against.filesOnly);
      if (one !== undefined) shared.push(one);
    }
    // Each place is named with what its own reading shares: places of one change that share the same are named together.
    if (shared.length === 0) apart += 1;
    else sharing.push(...together(shared));
  }
  return { mainline, base: mine.base, files: mine.lines.size, asked, sharing, apart, unread, filesCut, otherBase };
}

/**
 * Every change of the repository at `here`, whose commit is `head`: each worktree's, with the pull requests that are that
 * change seen again, and each pull request that is none's. `which` says whether this checkout's change is among them, and
 * `within`, when given, the only files a worktree's untracked ones are looked for among.
 */
function candidatesOf(here: string, head: string, mainline: string, pullRequests: () => readonly ListedPullRequest[], which: 'every' | 'others', within?: ReadonlySet<string>): { readonly candidates: Iterable<Candidate>; readonly unread: readonly string[] } {
  const trees = worktreesOf(here);
  const ownBranch = trees.find((tree) => real(tree.path) === here)?.branch;
  const byHead = new Map<string, Candidate>();
  const byBranch = new Map<string, Candidate>();
  // The worktrees are read while the host lists the pull requests.
  const reading = readWorktrees(trees.filter((tree) => which === 'every' || real(tree.path) !== here), mainline, within);
  const pulls = pullRequests();
  const { read, unread } = reading.take();
  for (const { tree, base, names } of read) {
    const change: ReadChange = { base, at: tree.path, head: tree.head, untracked: names.untracked, named: new Set([...names.files, ...names.untracked]) };
    const candidate: Candidate = { place: { kind: 'worktree', path: tree.path, ...(tree.branch === undefined ? {} : { branch: tree.branch }) }, read: { change }, pulled: [] };
    // Each worktree holds its own change, edits included: a second one on the same commit is keyed by its path.
    byHead.set(byHead.has(tree.head) ? `${tree.head} ${tree.path}` : tree.head, candidate);
    if (tree.branch !== undefined) byBranch.set(tree.branch, candidate);
  }
  const heads = [...new Set(pulls.flatMap(({ head: commit }) => (commit === undefined ? [] : [commit])))];
  const named = readChangeNames(heads.map((commit) => ({ at: here, head: commit, worktree: false })), mainline).take();
  const commits = new Map(heads.map((commit, at) => [commit, commitRead(commit, named[at]!)]));
  for (const pull of pulls) {
    // A pull request is a worktree's change when, from this repository, it is on that worktree's branch, pushed then or earlier,
    // and otherwise when it points at that worktree's commit: worktrees cut at one commit differ by their edits, and the branch tells them apart.
    const sameRepository = pull.crossRepository !== true;
    const onBranch = sameRepository ? byBranch.get(pull.branch) : undefined;
    if (which === 'others' && onBranch === undefined && (pull.head === head || (sameRepository && ownBranch !== undefined && pull.branch === ownBranch))) continue;
    const place: ProposalPlace = { kind: 'pull-request', number: pull.number, branch: pull.branch, words: pull.words };
    if (pull.head === undefined) {
      // No commit to share with another: it is its own change, keyed by its number.
      const filesOnly = { filesOnly: 'head-not-given' } as const;
      if (onBranch === undefined) byHead.set(`#${String(pull.number)}`, { place, read: filesOnly, pull, pulled: [] });
      else onBranch.pulled.push({ place, read: filesOnly, pull });
      continue;
    }
    const fromCommit = commits.get(pull.head)!;
    const seen = onBranch ?? byHead.get(pull.head);
    if (seen === undefined) byHead.set(pull.head, { place, read: fromCommit, pull, pulled: [] });
    else seen.pulled.push({ place, read: fromCommit, pull });
  }
  return { candidates: byHead.values(), unread };
}

/** One change that is not merged: every place it was seen in, and the files it changes from where it left the mainline, as git spells them. */
export interface UnmergedChange {
  readonly places: readonly UnmergedPlace[];
  /** Whether it is the change of the checkout that asked. */
  readonly here: boolean;
  readonly files: readonly string[];
}

/** Every change of a repository that is not merged, and what of them could not be read whole. */
export interface UnmergedWork extends Pick<UnmergedChanges, 'unread' | 'filesCut' | 'otherBase'> {
  readonly changes: readonly UnmergedChange[];
}

/**
 * Every unmerged change {@link unmergedChanges} would set beside one, this
 * checkout's among them, and none set beside another. A change seen in a
 * worktree and in its pull request is one change, of the files either holds.
 */
export function unmergedWork(root: string, mainline: string, pullRequests: () => readonly ListedPullRequest[]): UnmergedWork {
  const here = real(git(root, ['rev-parse', '--show-toplevel']).trim());
  // Asked before any change is read: a mainline git does not hold is a refusal, not every worktree unread.
  const isMainline = mainlineBranch(here, mainline);
  const { candidates, unread } = candidatesOf(here, git(here, ['rev-parse', 'HEAD']).trim(), mainline, pullRequests, 'every');
  const filesCut: ProposalPlace[] = [];
  const otherBase: { place: ProposalPlace; base: string }[] = [];
  const changes: UnmergedChange[] = [];
  for (const candidate of candidates) {
    const readings = [candidate, ...candidate.pulled];
    for (const reading of readings) partlyRead(reading, isMainline, filesCut, otherBase);
    const files = new Set(readings.flatMap(({ read, pull }) => ('change' in read ? [...read.change.named] : pull?.files ?? [])));
    const places = readings.map(({ place }) => place);
    if (files.size > 0) changes.push({ places, here: places.some((place) => place.kind === 'worktree' && real(place.path) === here), files: [...files].sort() });
  }
  return { changes, unread, filesCut, otherBase };
}

/** Names `reading` where only the files its host lists were read, and the list may not be what git would say. */
function partlyRead({ place, read, pull }: Reading, isMainline: (branch: string) => boolean, filesCut: ProposalPlace[], otherBase: { place: ProposalPlace; base: string }[]): void {
  if ('change' in read || pull === undefined || place.kind !== 'pull-request') return;
  if (pull.filesCut === true) filesCut.push(place);
  if (pull.base !== undefined && !isMainline(pull.base)) otherBase.push({ place, base: pull.base });
}
