/**
 * Move a checkout's record onto a newer milestone, keeping the cases it ran.
 *
 * A checkout's record is the milestone it was laid on with its own runs
 * folded in, and its ledger (`own-layer.ts`) says which tests are whose. When
 * a fetch brings a newer snapshot of the mainline, the record is rebuilt from
 * that snapshot's bytes with this checkout's tests laid over it, the way a
 * run's are. A file a run that still counts finished is this checkout's whole;
 * of any other it ran, only the cases whose last run counts are. Every other
 * case is the milestone's, and evidence and date come from that one answer.
 *
 * Only forward along HEAD's history. The new snapshot must be an ancestor of
 * HEAD and descend from the pinned one; a snapshot of a commit this branch
 * does not contain is someone else's base, and a pin git cannot place is
 * kept. The milestone usually answers for tests that ran off its history.
 * A validated last-push carry can retain rows standing on divergent commits,
 * because selection compares each of those commits with the new tree.
 *
 * The milestone's own files are read and never written.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { shallow } from '../commit-changes.js';
import { carriedSources } from './carried-sources.js';
import { followRowsIn } from './case-cuts.js';
import { textsIn, textsOf, type ModuleTexts } from './case-landing.js';
import { caseSectionsOf, withCaseSections } from './case-record.js';
import { repinnedCases } from './case-layer.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { writeCommitRuns, type CommitRuns, type StandingEntry } from './commit-runs.js';
import { openSetExecutionIndex } from './execution-set-format.js';
import { layEyes, readableEyes } from './eyes-record.js';
import { decodeTestCoverage } from './format.js';
import { layCoverage } from './format-layer.js';
import { openTestCoverage, wholeCoverage } from './format-view.js';
import { editsBetween } from './region-edit.js';
import { withIndexLock } from './index-lock.js';
import type { TestCoverage } from './coverage.js';
import { partlyIn, partOf, whatLanded, type Landing } from './landings.js';
import { landedOf, ranOn, standKey } from './standing-after.js';
import { opensFetched, type LastFetched } from './mainline-layer.js';
import { pinOf, readOwnLayer, writeOwnLayer, type OwnLayer, type OwnState } from './own-layer.js';
import { writeCoverageBytes } from './record-bytes.js';
import { lastRunsOf, testPlaces, type TestPlace } from './test-places.js';

/** Why the milestone's answer replaces one of the checkout's. */
type RepinDrop = 'newer-record' | 'no-row' | 'unplaceable' | 'probes';

/** What {@link repinOwnLayer} did, and why it left the pin when it did. */
export type Repin =
  | {
      readonly repinned: true;
      readonly from: string;
      readonly to: string;
      /** Test files the record keeps evidence of from this checkout: every case, or only those its runs in part ran. */
      readonly kept: readonly string[];
      /** Test files the record keeps only the cases of: their rows are the new record's. */
      readonly cased: readonly string[];
      readonly dropped: readonly string[];
      /** Counts by reason for rows the milestone replaced. */
      readonly droppedBecause: Readonly<Partial<Record<RepinDrop, number>>>;
    }
  | { readonly repinned: false; readonly why: RepinRefusal };

/** Why {@link repinOwnLayer} left the record on the milestone it stands on. */
export type RepinRefusal =
  /** The record has no ledger, or the ledger names no milestone: there is nothing to move. */
  | 'unpinned'
  /** The record already stands on this milestone. */
  | 'current'
  /** The fetched snapshot is of another mainline than the pinned one. */
  | 'other-mainline'
  /** HEAD does not contain the fetched snapshot's commit. */
  | 'not-ancestor'
  /** The fetched snapshot does not descend from the pinned one: it is older, or on another line. */
  | 'behind'
  /** Git could not say: a shallow clone, or a commit this clone lacks. */
  | 'unknown'
  /** Another process holds the record. */
  | 'busy'
  /** The record or the snapshot does not read in this build. */
  | 'unreadable';

/**
 * Re-base the record at `coverageFile` in the checkout at `root` onto `record`
 * when the rules above allow, under the record's lock. The ledger is written
 * last: a process killed before it leaves the old ledger beside the new
 * record, which only over-claims tests as this checkout's.
 */
export async function repinOwnLayer(coverageFile: string, record: LastFetched, root: string): Promise<Repin> {
  // One process per pair of commits, however many states stand on one, and
  // across the checks before the lock and under it.
  const asked = new Map<string, boolean | undefined>();
  const isAncestor: IsAncestor = (older, newer) => {
    const key = `${older}..${newer}`;
    if (!asked.has(key)) asked.set(key, ancestor(root, older, newer));
    return asked.get(key);
  };
  const why = refusal(await readOwnLayer(coverageFile), record, isAncestor);
  if (why !== undefined) return { repinned: false, why };
  // Re-read under the lock since a landing can change the ledger.
  const locked = await withIndexLock(coverageFile, async (): Promise<Repin> => {
    const layer = await readOwnLayer(coverageFile);
    const refused = refusal(layer, record, isAncestor);
    return refused === undefined ? repin(coverageFile, record, root, layer!, isAncestor) : { repinned: false, why: refused };
  });
  return locked.held ? locked.value : { repinned: false, why: 'busy' };
}

/** Whether `older` is an ancestor of `newer`; `undefined` when Git cannot say. */
type IsAncestor = (older: string, newer: string) => boolean | undefined;

function refusal(layer: OwnLayer | undefined, record: LastFetched, isAncestor: IsAncestor): RepinRefusal | undefined {
  const pinned = layer?.pinned;
  if (pinned === undefined) return 'unpinned';
  // A whole record at the pinned commit replaces the partial one the pin stands on.
  if (pinned.commit === record.commit && (pinned.partial !== true || record.partial === true)) return 'current';
  if (pinned.mainline !== record.mainline) return 'other-mainline';
  const contained = isAncestor(record.commit, 'HEAD');
  if (contained === undefined) return 'unknown';
  if (!contained) return 'not-ancestor';
  const ahead = isAncestor(pinned.commit, record.commit);
  if (ahead === undefined) return 'unknown';
  return ahead ? undefined : 'behind';
}

async function repin(coverageFile: string, record: LastFetched, root: string, layer: OwnLayer, isAncestor: IsAncestor): Promise<Repin> {
  let ownBytes: Buffer;
  let own: TestCoverage;
  let milestone: Buffer;
  let instrumentation: string;
  let texts: ModuleTexts;
  let milestoneTests: readonly string[];
  let published: CommitRuns | undefined;
  try {
    ownBytes = await readFile(coverageFile);
    own = decodeTestCoverage(ownBytes);
    milestone = await readFile(record.coverage);
    published = opensFetched(milestone, record.runs === undefined ? undefined : await readFile(record.runs));
    // A milestone the layer cannot open whole would be laid as nothing, and
    // the record would lose every row this checkout did not run.
    const whole = wholeCoverage(milestone);
    if (whole === undefined) return { repinned: false, why: 'unreadable' };
    // Rows recorded under other probes cannot be laid over the milestone's:
    // it answers for every test.
    instrumentation = whole.view.instrumentation;
    texts = textsIn(whole.view);
    milestoneTests = Array.from(whole.view.testPath.all(), (path) => whole.view.string(path));
  } catch {
    return { repinned: false, why: 'unreadable' };
  }
  const runsBefore = await readCommitRuns(coverageFile);
  const keeps = keptByMove({
    layer, commit: own.commit, runs: runsBefore, tests: [...new Set(own.tests.map((test) => test.file))],
    sameProbes: instrumentation === own.instrumentation,
    toMilestone: standsTo(root, record.commit, isAncestor),
    sincePin: (at) => isAncestor(layer.pinned!.commit, at) === true,
  });
  const { whole, partly, ran, cased, dropped } = keeps;
  const kept = new Set(ran.flatMap((state) => state.files));
  const casedKept = new Set(cased.flatMap((state) => state.files));
  const keptCases = new Set([...whole, ...casedKept]);
  // The record names a commit its rows were cut at: this checkout's last run's
  // while it keeps a test that run left there, else the milestone's, and every
  // test it keeps from an earlier run stands where that run left it. A commit
  // none of them ran at would charge each test the change between that commit
  // and the milestone, which none of them saw.
  const commit = ran.find((state) => state.commit === own.commit)?.commit ?? record.commit;
  // Under the milestone's probes, so a subset of nothing lays the milestone as it is.
  const subset = { ...ownSubset(own, kept), instrumentation, commit };
  const ownCases = caseSectionsOf(ownBytes);
  const bytes = layCoverage(milestone, subset, await carriedSources(root, milestone, subset), undefined, undefined, ownCases.index);

  const milestoneCases = caseSectionsOf(milestone);
  const view = openTestCoverage(bytes);
  // The milestone's rows of a module this checkout did not record may have been
  // re-cut to the text on disk; the cases held for it are laid onto the same cut.
  // The milestone's cases were cut at its texts and this checkout's at its own;
  // the cases land through the edit between them.
  const edits = editsBetween(root, undefined, [record.commit, own.commit]);
  const ownTexts = textsOf(own);
  const { merged, kept: keptIds } = repinnedCases(milestoneCases.index, ownCases.index, keptCases, (file) => {
    const [from, to] = [texts.get(file), ownTexts.get(file)];
    return from === undefined || to === undefined ? undefined : edits(file, from, to);
  }, partly);
  const cases = merged === undefined ? undefined : followRowsIn({ index: merged }, view, texts, edits).index;
  const eyes = repinnedEyes(milestoneCases.eyes, ownCases.eyes, cases, keptIds);
  const runs = repinnedRuns(runsBefore, commit, record, published, milestoneTests, keeps);

  // The snapshot first: its new rows beside the old runs record read the
  // milestone's tests from the old pin, which only widens, where the new runs
  // record beside the old rows would read changes since the old pin as
  // nobody's. The cases go in the same write; the last run and what it laid
  // over describe a run over the old pin and go with it.
  await writeCoverageBytes(coverageFile, withCaseSections(bytes, {
    ...(cases === undefined ? {} : { index: cases }),
    ...(eyes === undefined ? {} : { eyes }),
  }));
  if (runs === undefined) await rm(commitRunsFile(coverageFile), { force: true });
  else await writeCommitRuns(commitRunsFile(coverageFile), runs);
  await writeOwnLayer(coverageFile, { pinned: pinOf(record), ran, ...(cased.length === 0 ? {} : { cased }) });
  const droppedBecause: Partial<Record<RepinDrop, number>> = {};
  for (const why of dropped.values()) droppedBecause[why] = (droppedBecause[why] ?? 0) + 1;
  return {
    repinned: true, from: layer.pinned!.commit, to: record.commit, kept: [...kept], cased: [...casedKept].filter((file) => !kept.has(file)),
    dropped: [...dropped.keys()], droppedBecause,
  };
}

/** Where a commit stands to the milestone: at it or after it, before it, on another line, or not known. */
type ToMilestone = 'since' | 'before' | 'apart' | 'unknown';

/** A checkout's record about to move, and what Git says of the commits its runs were made at. */
interface Moving {
  readonly layer: OwnLayer;
  /** The commit the record names. */
  readonly commit: string | undefined;
  readonly runs: CommitRuns | undefined;
  /** The test files the record holds a row of. */
  readonly tests: readonly string[];
  /** Whether the milestone was recorded under the record's probes: rows and cases move only with them. */
  readonly sameProbes: boolean;
  readonly toMilestone: (commit: string) => ToMilestone;
  /** Whether a commit descends from the milestone the record stands on now. */
  readonly sincePin: (commit: string) => boolean;
}

/** What the record keeps of the checkout's runs, and what the milestone answers for instead. */
interface Kept {
  /** The files whose row stands where the checkout's own run finished them. */
  readonly rows: ReadonlySet<string>;
  /** Those of them kept with every case. */
  readonly whole: ReadonlySet<string>;
  /** Of each other file kept, the cases whose last run counts. */
  readonly partly: ReadonlyMap<string, ReadonlySet<string>>;
  /** Whether a run at `commit` counts for `file`. */
  readonly counts: (commit: string | undefined, file: string) => boolean;
  /** The ledger of what is kept: rows, and the cases landed without one. */
  readonly ran: readonly OwnState[];
  readonly cased: readonly OwnState[];
  /** The files whose rows the milestone replaced, with why. */
  readonly dropped: ReadonlyMap<string, RepinDrop>;
}

/** Why a run at `commit` does not count for `file`; `undefined` when it does. */
type Refusal = (commit: string, file: string) => RepinDrop | undefined;

/**
 * What the record keeps of each file the checkout ran: the whole of it, the
 * cases whose last run still counts, or nothing.
 *
 * A run made since the milestone counts. So does one that diverged from it, as
 * a rebase leaves the runs before it, where the ledger (`own-layer.ts`) names a
 * verified carry of the file: selection compares that commit with the new tree.
 * Only the checkout's own runs are carried. The runs record also holds the
 * stands the old milestone's record came with, some at commits off its line,
 * and the newer milestone answers for those.
 */
function keptByMove(moving: Moving): Kept {
  const { layer, commit, runs, tests } = moving;
  // Cases a run landed without measuring stand on their own commit, under
  // whichever row the new record holds of their file.
  const cased = splitLedger(layer.cased ?? [], refusalIn(layer.cased ?? [], moving));
  const refusal = refusalIn(layer.ran, moving);
  const counts = (at: string | undefined, file: string): boolean => at !== undefined && refusal(at, file) === undefined;
  // The runs record says which run each case last ran in, for its evidence as
  // for its date.
  const { places } = testPlaces({ commit, runs, tests });
  const rows = new Set<string>();
  const whole = new Set<string>();
  const partly = new Map<string, ReadonlySet<string>>();
  const ran = splitLedger(layer.ran, (at, file) => {
    const why = refusal(at, file);
    const place = places.get(file);
    // A row stands only where the record this checkout laid still holds it.
    if (place === undefined) return why ?? 'no-row';
    const ids = [...new Set((place.partly ?? []).flatMap((run) => run.cases?.[file] ?? []))];
    const named = new Set(lastRunsOf(place, file, ids.map((id) => ({ id, name: id })))
      .flatMap(({ runs: last, cases = ids }) => (last.length === 1 && counts(last[0]!.commit, file) ? cases : [])));
    // Of a file the runs record says nothing of, the ledger alone answers.
    const finished = place.assumed === true ? place.partly === undefined && why === undefined : counts(place.commit, file);
    if (why !== undefined && !finished && named.size === 0) return why;
    if (finished) rows.add(file);
    // Cases refused above are not this checkout's to keep, though the row of their file is.
    if (finished && !cased.refused.has(file)) whole.add(file);
    else partly.set(file, named);
    return undefined;
  });
  const states = ran.stands.map((state) => withKeptRuns(state, places, (at, file) => counts(at, file) && moving.toMilestone(at) === 'apart'));
  return { rows, whole, partly, counts, ran: states, cased: cased.stands, dropped: ran.refused };
}

/** Which runs count for the files of `ledger`, one list of the checkout's ledger. */
function refusalIn(ledger: readonly OwnState[], { layer, sameProbes, toMilestone, sincePin }: Moving): Refusal {
  if (!sameProbes) return () => 'probes';
  const verified = new Set([...layer.ran, ...(layer.cased ?? [])]
    .flatMap((state) => state.carriedFrom ?? [])
    .filter((commit) => ['since', 'apart'].includes(toMilestone(commit))));
  const vouched = new Set(ledger.flatMap((state) => (state.carriedFrom?.some((commit) => verified.has(commit)) === true ? state.files : [])));
  // The checkout ran at the commits its ledger names, and at others since its pin.
  const listed = new Set(ledger.map((state) => state.commit));
  return (commit, file) => {
    const stands = toMilestone(commit);
    if (stands === 'since') return undefined;
    if (stands === 'before') return 'newer-record';
    const carried = stands === 'apart' && vouched.has(file) && (verified.has(commit) || listed.has(commit) || sincePin(commit));
    return carried ? undefined : 'unplaceable';
  };
}

/** `ledger` with only the files `refusal` lets stand, and why it refused each other. */
function splitLedger(ledger: readonly OwnState[], refusal: Refusal): { readonly stands: readonly OwnState[]; readonly refused: ReadonlyMap<string, RepinDrop> } {
  const refused = new Map<string, RepinDrop>();
  const stands = ledger.flatMap((state) => {
    const files = state.files.filter((file) => {
      const why = refusal(state.commit, file);
      if (why !== undefined) refused.set(file, why);
      return why === undefined;
    });
    return files.length === 0 ? [] : [{ ...state, files }];
  });
  return { stands, refused };
}

/**
 * `state` with the commits of the runs its files were kept from that `apart`
 * accepts. The ledger names one commit for each file, and the next move's pin
 * is newer than these runs, so only their names tell them from the milestone's.
 */
function withKeptRuns(state: OwnState, places: ReadonlyMap<string, TestPlace>, apart: (commit: string, file: string) => boolean): OwnState {
  if (state.carriedFrom === undefined) return state;
  const kept = state.files.flatMap((file) => {
    const place = places.get(file);
    return place === undefined ? [] : [place, ...(place.partly ?? [])].flatMap(({ commit }) => (commit !== undefined && apart(commit, file) ? [commit] : []));
  });
  return { ...state, carriedFrom: [...new Set([...state.carriedFrom, ...kept])].sort(codeUnitOrder) };
}

/**
 * The rows of `own` that `tests` answer for, as a run of those tests would
 * have laid them: their test rows, and every module with only their
 * crossings. A module none of them entered is left out, so the milestone's
 * row of it stands.
 */
function ownSubset(own: TestCoverage, tests: ReadonlySet<string>): TestCoverage {
  const modules = own.modules.flatMap((module) => {
    const blocks = module.blocks.map((block) => ({
      ...block,
      testFiles: block.testFiles.filter((test) => tests.has(test)),
      ...(block.loadedBy === undefined ? {} : { loadedBy: block.loadedBy.filter((test) => tests.has(test)) }),
    }));
    const entered = blocks.some((block) => block.testFiles.length > 0 || (block.loadedBy?.length ?? 0) > 0);
    return entered ? [{ ...module, blocks }] : [];
  });
  return { ...own, tests: own.tests.filter((test) => tests.has(test.file)), modules };
}

/**
 * The Eyes section once the record stands on the milestone: the journals of
 * the cases `kept` names are the record's `own`, as a run of them would have
 * laid them, and every other case's are the milestone's. A case the repinned
 * index no longer holds has none, and a section that does not read is none.
 */
function repinnedEyes(milestone: Uint8Array | undefined, own: Uint8Array | undefined, merged: Uint8Array | undefined, kept: readonly string[]): Uint8Array | undefined {
  const index = merged === undefined ? undefined : openSetExecutionIndex(merged);
  if (index === undefined) return undefined;
  const ours = new Set(kept);
  const held = readableEyes(own);
  const fresh = held === undefined ? undefined : {
    watched: held.watched.filter((id) => ours.has(id)),
    journals: held.journals.filter((row) => ours.has(row.case)),
  };
  return layEyes(milestone, fresh, () => index.tests.map((test) => test.id), kept);
}

/**
 * The runs record once the record stands on `record`, its change starting there:
 * a file the checkout keeps whole stands where its own runs left it, and every
 * other where the run that published the record left it (`published`), or at the
 * milestone where that says nothing, with the checkout's partial runs that still
 * count beside it, naming only the cases kept from them. A kept file neither
 * places stands where the checkout's runs started, assumed; with no start either
 * the record says nothing of where its tests stand.
 */
function repinnedRuns(
  held: CommitRuns | undefined,
  commit: string,
  record: LastFetched,
  published: CommitRuns | undefined,
  milestoneTests: readonly string[],
  { rows, whole, partly, counts }: Kept,
): CommitRuns | undefined {
  if (held === undefined) return undefined;
  // What the checkout keeps of a run of its own at `at`.
  const mine = (run: Pick<StandingEntry, 'files' | 'partly' | 'cases'>, at: string | undefined) => {
    const part = new Map<string, readonly string[] | undefined>();
    for (const file of run.partly ?? []) {
      const named = partly.get(file);
      if (whole.has(file)) part.set(file, run.cases?.[file]);
      else if (named !== undefined && counts(at, file)) part.set(file, (run.cases?.[file] ?? []).filter((id) => named.has(id)));
    }
    return { files: run.files.filter((file) => rows.has(file)), ...partOf(part) };
  };
  // The install and texts the record kept were measured at the commit it
  // named; moved to another, which repairs a runs record a crash left naming
  // another, they would be compared from the wrong one, so they are dropped
  // and compared from the new commit.
  const moved = commit !== held.commit;
  const landings = held.landings.flatMap((landing): Landing[] => {
    const its = mine(landing, held.commit);
    if (its.files.length === 0 && its.partly === undefined) return [];
    const { partly: _part, cases: _cases, installed, texts, ...rest } = landing;
    return [{
      ...rest,
      ...its,
      ...(moved || installed === undefined ? {} : { installed }),
      ...(moved || texts === undefined ? {} : { texts }),
    }];
  });
  // One entry per stand; a stand's time is the one run's that put it there.
  // Two records may hold a stand of one run: its files and what it ran in part are both kept.
  type Group = { readonly stand: StandingEntry; readonly files: string[]; readonly partly: Map<string, readonly string[] | undefined> };
  const groups = new Map<string, Group>();
  const standAt = ({ partly: part, cases, ...stand }: StandingEntry, files: readonly string[]): void => {
    const group: Group = groups.get(standKey(stand)) ?? { stand, files: [], partly: new Map() };
    group.files.push(...files);
    for (const file of part ?? []) group.partly.set(file, cases?.[file]);
    groups.set(standKey(stand), group);
  };
  const others = new Set(milestoneTests.filter((file) => !rows.has(file)));
  const milestone = new Set(others);
  // A test the record landed stands at its commit, whatever its standing says;
  // the landings are laid after the standing all the same, being later runs, so
  // the stands stay earliest first.
  const landed = (published?.landings ?? []).map((landing) => [landing, landing.files.filter((one) => milestone.delete(one))] as const);
  // A record that did not run every test says where the others stand, and
  // they keep that stand: moved to its commit, the change since would be
  // charged to nobody.
  for (const entry of published?.standing ?? []) {
    const { partly: _part, cases: _cases, ...stand } = entry;
    standAt({ ...stand, files: [], ...partlyIn(entry, (one) => others.has(one)) }, entry.files.filter((one) => milestone.delete(one)));
  }
  for (const [landing, files] of landed) {
    // A run that landed a test in part at the milestone stays beside wherever the test stands.
    standAt({ commit: record.commit, files: [], ...ranOn(landing), ...landedOf(landing), ...partlyIn(landing, (one) => others.has(one)) }, files);
  }
  standAt({ commit: record.commit, files: [] }, [...milestone]);
  // The checkout's runs come after the milestone's, whose cases theirs replaced.
  const placed = new Set([...others, ...whatLanded(landings).files]);
  for (const entry of held.standing ?? []) {
    const { partly: _part, cases: _cases, ...stand } = entry;
    const { files, ...part } = mine(entry, entry.commit);
    standAt({ ...stand, files: [], ...part }, files);
    for (const file of files) placed.add(file);
  }
  // Where the record cannot place a kept test, it stands where the runs started,
  // assumed, and with no start the record does not say (`commit-runs.ts`).
  const unplaced = [...whole, ...partly.keys()].filter((file) => !placed.has(file));
  if (held.over !== undefined) standAt({ commit: held.over, files: [], assumed: true }, unplaced);
  const known = unplaced.length === 0 || held.over !== undefined;
  const standing = [...groups.values()]
    .filter(({ files, partly: part }) => files.length > 0 || part.size > 0)
    .map(({ stand, files, partly: part }) => ({ ...stand, files: [...new Set(files)].sort(codeUnitOrder), ...partOf(part) }));
  return {
    commit,
    over: record.commit,
    latest: held.latest,
    runs: held.runs,
    ...(known ? { standing } : {}),
    landings,
  };
}

/** Whether `older` is an ancestor of `newer` in `root`, or `undefined` when Git cannot say. */
function ancestor(root: string, older: string, newer: string): boolean | undefined {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', older, newer], { cwd: root, stdio: 'ignore' });
    return true;
  } catch (error) {
    return (error as { status?: number }).status === 1 ? false : undefined;
  }
}

/** Where a commit stands to `milestone`, as Git says. */
function standsTo(root: string, milestone: string, isAncestor: IsAncestor): (commit: string) => ToMilestone {
  let cut: boolean | undefined;
  return (commit) => {
    const follows = isAncestor(milestone, commit);
    if (follows === true) return 'since';
    const precedes = follows === undefined ? undefined : isAncestor(commit, milestone);
    if (precedes === true) return 'before';
    // A negative ancestry check in a shallow clone can hide an older ancestor.
    return precedes === undefined || (cut ??= shallow(root)) ? 'unknown' : 'apart';
  };
}
