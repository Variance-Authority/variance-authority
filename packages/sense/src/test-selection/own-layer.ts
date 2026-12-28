/**
 * Which rows and cases of a checkout's record are its own, and which
 * milestone the rest are read from.
 *
 * The record is one file, because every query reads it and a join per read is
 * the cost `format-layer.ts` avoids. Folded, it no longer says which rows came
 * from the mainline's record and which from this checkout's runs, so a newer
 * mainline record would have nothing to replace. Its ledger,
 * `coverage.layer.json`, says so ({@link OwnLayer}): what the checkout ran and
 * the state it ran over, rows and cases apart, since a run that measured
 * nothing lands cases a row was never measured for. Everything neither list
 * names is the milestone's. Every writer of the record writes the ledger; a
 * record with none was written before there was one, and says nothing.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync } from 'node:fs';
import type { Obligation } from '../native-record.js';
import type { LocalEntries } from './local-entries.js';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { native } from '../addon.js';
import type { CoverageTest } from './coverage.js';
import { writeCoverageBytes } from './record-bytes.js';

/** The ledger beside a checkout's record. */
export interface OwnLayer {
  /** The milestone the record stands on, as `fetched.json` named it; absent when laid from the primary checkout's, which is no milestone. */
  readonly pinned?: Pinned;
  /**
   * The tests this checkout ran, by the state they ran over, the latest landing
   * last. A test is in one entry. A state is the commit, and a tree when the run
   * was made over uncommitted edits; the rows' module digests decide whether a
   * module changed since.
   */
  readonly ran: readonly OwnState[];
  /**
   * The tests whose cases alone this checkout landed, by the same states. Their
   * rows stay whoever's they were: a row is never given a commit that did not
   * measure it. Absent when there are none.
   */
  readonly cased?: readonly OwnState[];
}

/** A milestone: the mainline's record a checkout's record stands on. */
export interface Pinned {
  readonly mainline: string;
  readonly commit: string;
  /** The mainline's entry was partial, so a whole one at the same commit is still a milestone to move to. */
  readonly partial?: true;
}

/** The pin of the record `fetched` names. */
export function pinOf(fetched: Pinned): Pinned {
  return { mainline: fetched.mainline, commit: fetched.commit, ...(fetched.partial === true ? { partial: true } : {}) };
}

/** Tests one or more runs of this checkout observed over one state. */
export interface OwnState {
  readonly commit: string;
  /**
   * The git tree of the working state, when the run was made over uncommitted
   * edits. It only names the state: its objects are let go once written, so
   * the id is compared, never opened.
   */
  readonly tree?: string;
  /**
   * Verified commits this state's observations were made at before it: a prior
   * push's, and those of the checkout's own runs kept through a move.
   */
  readonly carriedFrom?: readonly string[];
  /** In code-unit order. */
  readonly files: readonly string[];
}

/** Where the ledger of the record at `coverageFile` is kept. */
export function ownLayerFile(coverageFile: string): string {
  const stem = coverageFile.endsWith('.bin') ? coverageFile.slice(0, -'.bin'.length) : coverageFile;
  return `${stem}.layer.json`;
}

/** The ledger beside `coverageFile`, or `undefined` when there is none or it does not read as one. */
export async function readOwnLayer(coverageFile: string): Promise<OwnLayer | undefined> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(ownLayerFile(coverageFile), 'utf8'));
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || !Array.isArray((value as OwnLayer).ran)) return undefined;
  const { pinned, ran, cased } = value as OwnLayer;
  const states = statesOf(ran);
  const cases = cased === undefined ? [] : Array.isArray(cased) ? statesOf(cased) : undefined;
  if (states === undefined || cases === undefined) return undefined;
  return {
    ...(typeof pinned?.mainline === 'string' && typeof pinned.commit === 'string' ? { pinned: pinOf(pinned) } : {}),
    ran: states,
    ...(cases.length === 0 ? {} : { cased: cases }),
  };
}

/** The states of a ledger list, or `undefined` when one does not read as a state. */
function statesOf(listed: readonly OwnState[]): OwnState[] | undefined {
  const states = listed.filter(
    (state) => typeof state?.commit === 'string' && Array.isArray(state.files) && state.files.every((file) => typeof file === 'string'),
  );
  if (states.length !== listed.length) return undefined;
  return states.map((state) => ({
    commit: state.commit,
    ...(typeof state.tree === 'string' ? { tree: state.tree } : {}),
    ...(Array.isArray(state.carriedFrom) && state.carriedFrom.length > 0 && state.carriedFrom.every((at) => typeof at === 'string')
      ? { carriedFrom: state.carriedFrom } : {}),
    files: state.files,
  }));
}

export async function writeOwnLayer(coverageFile: string, layer: OwnLayer): Promise<void> {
  await writeCoverageBytes(ownLayerFile(coverageFile), Buffer.from(`${JSON.stringify(layer, null, 2)}\n`));
}

/**
 * Record the verified commits in the private artifact `carry take` will
 * install. A shallow restore hands in none and clears any earlier marks.
 */
export async function markCarriedOwnStates(coverageFile: string, commits: ReadonlySet<string>): Promise<void> {
  const layer = await readOwnLayer(coverageFile);
  if (layer === undefined) return;
  const mark = (entry: OwnState): OwnState => {
    const { carriedFrom, ...state } = entry;
    const verified = [...new Set([...(carriedFrom ?? []), state.commit].filter((at) => commits.has(at)))].sort(codeUnitOrder);
    if (verified.length === 0) return carriedFrom === undefined ? entry : state;
    if (verified.length === carriedFrom?.length && verified.every((at, index) => at === carriedFrom[index])) return entry;
    return { ...state, carriedFrom: verified };
  };
  const ran = layer.ran.map(mark);
  const cased = layer.cased?.map(mark);
  const changed = ran.some((state, index) => state !== layer.ran[index]) || cased?.some((state, index) => state !== layer.cased![index]) === true;
  if (changed) await writeOwnLayer(coverageFile, { ...layer, ran, ...(cased === undefined ? {} : { cased }) });
}

/**
 * Update the ledger after a runner or shard fold has measured `tests`: their
 * rows move here, and a test it ran whole laid every case of its file with its
 * row, so an earlier landing of its cases alone no longer answers for any.
 */
export async function recordOwnRun(
  coverageFile: string,
  commit: string | undefined,
  tests: readonly Pick<CoverageTest, 'file' | 'complete'>[],
  editedRoot?: string,
): Promise<void> {
  if (commit === undefined) return;
  const layer = await readOwnLayer(coverageFile);
  if (layer === undefined) return;
  const { cased: held, ...rest } = layer;
  const whole = new Set(tests.flatMap((test) => test.complete ? [test.file] : []));
  const cased = (held ?? []).flatMap((state) => {
    const files = state.files.filter((file) => !whole.has(file));
    return files.length === 0 ? [] : [{ ...state, files }];
  });
  const tree = editedRoot === undefined ? undefined : workingTree(editedRoot);
  await writeOwnLayer(coverageFile, { ...rest, ran: observedOver(layer.ran, commit, tree, tests), ...(cased.length === 0 ? {} : { cased }) });
}

/**
 * Update the ledger after a run that measured nothing landed the cases of
 * `files`: only their cases move here, named by commit alone, and the rows of
 * their files stay whoever's they were. Each file was run whole: a run lands
 * its cases alone only when it finished every file it ran (`laidProbes`), so
 * no case of one is left at an earlier state.
 */
export async function recordOwnCases(coverageFile: string, commit: string | undefined, files: readonly string[]): Promise<void> {
  if (commit === undefined || files.length === 0) return;
  const layer = await readOwnLayer(coverageFile);
  if (layer === undefined) return;
  await writeOwnLayer(coverageFile, { ...layer, cased: observedOver(layer.cased ?? [], commit, undefined, files.map((file) => ({ file, complete: true }))) });
}

/** `states` once `tests` were observed over `commit` and `tree`: each test leaves the state it was in for this one. */
function observedOver(
  states: readonly OwnState[], commit: string, tree: string | undefined, tests: readonly Pick<CoverageTest, 'file' | 'complete'>[],
): OwnState[] {
  const observed = new Set(tests.map(({ file }) => file));
  const carried = new Map<string, readonly string[]>();
  const atState = new Map<string, { readonly origins?: readonly string[]; readonly files: string[] }>();
  const add = (origins: readonly string[] | undefined, files: readonly string[]): void => {
    const key = JSON.stringify(origins ?? []);
    const group = atState.get(key);
    if (group === undefined) atState.set(key, { ...(origins === undefined ? {} : { origins }), files: [...files] });
    else for (const file of files) group.files.push(file);
  };
  const earlier: OwnState[] = [];
  for (const state of states) {
    const remaining = state.files.filter((file) => !observed.has(file));
    if (state.carriedFrom !== undefined) for (const file of state.files) carried.set(file, state.carriedFrom);
    if (remaining.length === 0) continue;
    if (state.commit === commit && state.tree === tree) add(state.carriedFrom, remaining);
    else earlier.push({ ...state, files: remaining });
  }
  // An incomplete run leaves the other cases where they stood. The runs
  // record identifies which cases the partial run added at this commit.
  for (const test of tests) add(test.complete ? undefined : carried.get(test.file), [test.file]);
  return [...earlier, ...Array.from(atState.values(), ({ origins, files }) => ({
    commit,
    ...(tree === undefined ? {} : { tree }),
    ...(origins === undefined ? {} : { carriedFrom: origins }),
    files: [...new Set(files)].sort(codeUnitOrder),
  }))];
}

/** Every test `layer` says this checkout ran. */
export function ownTests(layer: OwnLayer): ReadonlySet<string> {
  return new Set(layer.ran.flatMap((state) => state.files));
}

/**
 * The git tree of the working state of `repository`, untracked files included
 * and ignored ones not, written through a copy of the index so the user's own
 * is never touched. `undefined` when it is HEAD's own tree, or git cannot
 * write one. The tree only names the state, so its objects are let go at once.
 */
export function workingTree(repository: string): string | undefined {
  const snapshot = snapshotTree(repository);
  if (!('tree' in snapshot)) return undefined;
  snapshot.close();
  try {
    return snapshot.tree === execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: repository, encoding: 'utf8' }).trim() ? undefined : snapshot.tree;
  } catch {
    return undefined;
  }
}

/**
 * The working state written as one tree, readable until `close`: run git with
 * `env` to read it. `beside` is what git said of the files it could not write,
 * which the tree holds as the index does. Or why git could not write the tree
 * at all. Git's lines are joined by `; ` so a note holds them on one line.
 */
export type Snapshot =
  | { readonly tree: string; readonly env: Readonly<Record<string, string>>; readonly close: () => void; readonly beside?: string; readonly graph?: string; readonly localEntries?: (file: string, asked: Obligation[], since: string[], noGit: boolean) => LocalEntries | null }
  | { readonly unwritten: string };

/**
 * The git tree of the working state of `repository`, as {@link workingTree}
 * writes it, whether or not HEAD holds the same: one tree every diff of a
 * reading names, so the files moving while it reads move none of its answers.
 *
 * Its objects go to a scratch store that borrows the repository's own, as git
 * quarantines a push it has not accepted yet: a selection run on every save
 * would otherwise leave a loose object per edited file in `.git/objects`.
 * A read through `env` borrows the scratch store in turn and keeps the
 * repository's as its own, so a blob a partial clone fetches for it stays.
 * `close` removes the scratch store, and the tree with it.
 */
export function snapshotTree(repository: string): Snapshot {
  const scratch = mkdtempSync(join(tmpdir(), 'variance-tree-'));
  const close = () => rmSync(scratch, { recursive: true, force: true });
  try {
    const path = (name: string) => resolve(repository, execFileSync('git', ['rev-parse', '--git-path', name], { cwd: repository, encoding: 'utf8' }).trim());
    const real = path('index');
    const alternates = (process.env['GIT_ALTERNATE_OBJECT_DIRECTORIES'] ?? '').split(delimiter).filter((dir) => dir !== '');
    const objects = join(scratch, 'objects');
    mkdirSync(objects);
    const copy = join(scratch, 'index');
    copyFileSync(real, copy);
    // The copy keeps the index's time: git reads an entry as new as it again, so an edit in that second is not taken for clean.
    const { atime, mtime } = statSync(real);
    utimesSync(copy, atime, mtime);
    const store = { GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: [path('objects'), ...alternates].join(delimiter) };
    const writing = { cwd: repository, env: { ...process.env, ...store, GIT_INDEX_FILE: copy }, encoding: 'utf8' as const, stdio: 'pipe' as const };
    let beside: string | undefined;
    try {
      execFileSync('git', ['add', '-A', '--ignore-errors'], writing);
    } catch (error) {
      // Git exits 1 for a file it passed over, and otherwise for an add it gave up on.
      if ((error as { status?: unknown }).status !== 1) throw error;
      beside = gitSaid(error);
    }
    // A read keeps the repository's store as its own and borrows the scratch one, so a blob a partial clone fetches for it stays.
    const env = { GIT_ALTERNATE_OBJECT_DIRECTORIES: [objects, ...alternates].join(delimiter) };
    return { tree: execFileSync('git', ['write-tree'], writing).trim(), env, close, ...(beside === undefined ? {} : { beside }) };
  } catch (error) {
    close();
    return { unwritten: gitSaid(error) };
  }
}

/** A selection's scratch tree, using the running daemon's staged tree when available. */
export function selectionSnapshot(repository: string): Snapshot {
  const kept = native()?.daemonSnapshot?.(repository);
  if (kept == null) return snapshotTree(repository);
  return { tree: kept.tree, env: { GIT_ALTERNATE_OBJECT_DIRECTORIES: kept.alternates }, close: () => kept.close(),
    ...(typeof kept.graph === 'string' ? { graph: kept.graph } : {}),
    ...(kept.localEntries === undefined ? {} : { localEntries: kept.localEntries.bind(kept) }) };
}

/** What git printed as it failed, on one line, or the failure's own message. */
function gitSaid(error: unknown): string {
  const stderr = (error as { stderr?: unknown }).stderr;
  const said = typeof stderr === 'string' ? stderr.trim().split(/\s*\n\s*/).join('; ') : '';
  return said !== '' ? said : error instanceof Error ? error.message : String(error);
}
