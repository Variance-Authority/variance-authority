/**
 * Move a checkout's record onto a newer milestone, keeping the tests it ran.
 *
 * A checkout's record is the milestone it was laid on with its own runs
 * folded in, and its ledger (`own-layer.ts`) says which tests are whose. When
 * a fetch brings a newer snapshot of the mainline, the record is rebuilt from
 * that snapshot's bytes with this checkout's tests laid over it, the way a
 * run's are: their rows, their crossings, their cases and their cases' Eyes
 * journals replace the milestone's, and every other test is the new
 * milestone's, unaltered.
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
import { carriedSources } from './carried-sources.js';
import { followRowsIn, standingAt } from './case-cuts.js';
import { textsIn, textsOf, type ModuleTexts } from './case-landing.js';
import { caseSectionsOf, withCaseSections } from './case-record.js';
import { layerCaseIndex } from './case-layer.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { writeCommitRuns, type CommitRuns, type StandingEntry } from './commit-runs.js';
import { linesOf, movedLines, type CaseLines } from './case-lines.js';
import { visitsOf } from './case-visits.js';
import { decodeSetExecutionIndex, encodeAsSetExecutionIndex, openSetColumns, openSetExecutionIndex } from './execution-set-format.js';
import { layEyes, readableEyes } from './eyes-record.js';
import { decodeTestCoverage } from './format.js';
import { layCoverage } from './format-layer.js';
import { openTestCoverage, wholeCoverage } from './format-view.js';
import { editsBetween, type EditOf } from './region-edit.js';
import { withIndexLock } from './index-lock.js';
import type { TestCoverage } from './coverage.js';
import { partlyIn, partOf, whatLanded, type Landing } from './landings.js';
import { landedOf, ranOn, standKey } from './standing-after.js';
import { opensFetched, type LastFetched } from './mainline-layer.js';
import { pinOf, readOwnLayer, writeOwnLayer, type OwnLayer, type OwnState } from './own-layer.js';
import { writeCoverageBytes } from './record-bytes.js';

type RepinDrop = 'newer-record' | 'no-row' | 'unplaceable' | 'probes';

/** What {@link repinOwnLayer} did, and why it left the pin when it did. */
export type Repin =
  | {
      readonly repinned: true;
      readonly from: string;
      readonly to: string;
      /** Test files whose rows, and the cases beside them, the record keeps from this checkout. */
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
  } catch {
    return { repinned: false, why: 'unreadable' };
  }
  const held = new Set(own.tests.map((test) => test.file));
  const rejected = new Map<string, RepinDrop>();
  const cased = layer.cased ?? [];
  // A negative ancestry check in a shallow clone can hide an older ancestor.
  const carried = new Set([...layer.ran, ...cased].flatMap((state) => state.carriedFrom ?? []));
  const verified = carried.size === 0 ||
    execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8' }).trim() !== 'false'
    ? new Set<string>()
    : new Set([...carried].filter((commit) => refusedStand(isAncestor, commit, record.commit, true) === undefined));
  const standing = (ledger: readonly OwnState[], refused: Map<string, RepinDrop>): OwnState[] => ledger.flatMap((state) => {
    const preserved = state.carriedFrom?.some((commit) => verified.has(commit)) === true;
    // Cases cross the regions of the record they were laid in, so they move with its probes.
    const reason = instrumentation !== own.instrumentation ? 'probes' : refusedStand(isAncestor, state.commit, record.commit, preserved);
    // A partial observation can be older while its unrun siblings still
    // have divergent, verified evidence. Keep their respective identities.
    const refusal = preserved && reason === 'newer-record' ? undefined : reason;
    if (refusal === undefined) return [state];
    for (const file of state.files) refused.set(file, refusal);
    return [];
  });
  // A row stands only where the record this checkout laid still holds it.
  const states = standing(layer.ran, rejected).flatMap((state) => {
    for (const file of state.files) if (!held.has(file)) rejected.set(file, 'no-row');
    const files = state.files.filter((file) => held.has(file));
    return files.length === 0 ? [] : [{ ...state, files }];
  });
  // Cases a run landed without measuring stand on their own commit, under
  // whichever row the new record holds of their file. Refused, they are not
  // this checkout's to keep, whoever's row their file stands on.
  const staleCases = new Map<string, RepinDrop>();
  const casedStates = standing(cased, staleCases);
  const kept = new Set(states.flatMap((state) => state.files));
  const casedKept = new Set(casedStates.flatMap((state) => state.files));
  const keptCases = new Set([...[...kept].filter((file) => !staleCases.has(file)), ...casedKept]);
  // Of a file whose row a later partial run keeps, that run's cases stand and
  // the refused landing's do not: the runs record names which it laid.
  const runsBefore = await readCommitRuns(coverageFile);
  const stands = [...(runsBefore?.landings ?? []).map((landing) => ({ ...landing, commit: runsBefore!.commit })), ...(runsBefore?.standing ?? [])];
  const partly = new Map([...kept].filter((file) => staleCases.has(file)).map((file) => {
    const at = new Set(states.filter((state) => state.files.includes(file)).map((state) => state.commit));
    // A file the runs record names no cases of keeps none.
    return [file, new Set(stands.flatMap((stand) => stand.commit !== undefined && at.has(stand.commit) && stand.partly?.includes(file) === true ? stand.cases?.[file] ?? [] : []))] as const;
  }));
  // A row the new record replaced is dropped, though cases of its file stand.
  const dropped = [...rejected.keys()].filter((file) => !kept.has(file));
  const droppedBecause: Partial<Record<RepinDrop, number>> = {};
  for (const file of dropped) {
    const reason = rejected.get(file)!;
    droppedBecause[reason] = (droppedBecause[reason] ?? 0) + 1;
  }
  // The record names a commit its rows were cut at: this checkout's last run's
  // while it keeps a test that run left there, else the milestone's, and every
  // test it keeps from an earlier run stands where that run left it. A commit
  // none of them ran at would charge each test the change between that commit
  // and the milestone, which none of them saw.
  const commit = states.some((state) => state.commit === own.commit) ? own.commit : record.commit;
  // Under the milestone's probes, so a subset of nothing lays the milestone as it is.
  const subset = { ...ownSubset(own, kept), instrumentation, ...(commit === undefined ? {} : { commit }) };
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
  const { merged, laid } = repinnedCases(milestoneCases.index, ownCases.index, keptCases, (file) => {
    const [from, to] = [texts.get(file), ownTexts.get(file)];
    return from === undefined || to === undefined ? undefined : edits(file, from, to);
  }, partly);
  const heldAt = laid === undefined ? texts : standingAt(texts, laid, ownTexts);
  const cases = merged === undefined ? undefined : followRowsIn({ index: merged }, view, heldAt, edits).index;
  const eyes = repinnedEyes(milestoneCases.eyes, ownCases, cases, keptCases, partly);
  const recorded = Array.from(view.testPath.all(), (path) => view.string(path));
  const runs = repinnedRuns(runsBefore, commit, record, published, recorded, kept);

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
  await writeOwnLayer(coverageFile, { pinned: pinOf(record), ran: states, ...(casedStates.length === 0 ? {} : { cased: casedStates }) });
  return {
    repinned: true, from: layer.pinned!.commit, to: record.commit, kept: [...kept], cased: [...casedKept].filter((file) => !kept.has(file)), dropped, droppedBecause,
  };
}

/**
 * Keep observations made since the milestone and verified divergent commits.
 * Older observations and observations Git cannot place read the milestone.
 */
function refusedStand(
  isAncestor: IsAncestor, commit: string, milestone: string, canPlaceCarried: boolean,
): RepinDrop | undefined {
  const followsMilestone = isAncestor(milestone, commit);
  if (followsMilestone === true) return undefined;
  if (followsMilestone === undefined) return 'unplaceable';
  const precedesMilestone = isAncestor(commit, milestone);
  if (precedesMilestone === true) return 'newer-record';
  return precedesMilestone === false && canPlaceCarried ? undefined : 'unplaceable';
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

/** Whether the record keeps its own `test`: its file is one of `tests`, or `partly` names it. */
function keptCase(test: { readonly id: string; readonly file: string }, tests: ReadonlySet<string>, partly: ReadonlyMap<string, ReadonlySet<string>>): boolean {
  return tests.has(test.file) || partly.get(test.file)?.has(test.id) === true;
}

/**
 * The milestone's case index with the cases of `tests` laid over it from the
 * record's own, and of each file in `partly` only the cases it names, beside
 * the milestone's others. Without either there is nothing this checkout's
 * cases could be laid on, and the record carries none. `edit` gives, of a
 * module, the edit from the text the milestone cut it at to the text this
 * checkout did. `laid` is the index the kept cases were laid from, which names
 * the modules that now stand at this checkout's text; absent when none was.
 */
export function repinnedCases(
  milestone: Uint8Array | undefined,
  own: Uint8Array | undefined,
  tests: ReadonlySet<string>,
  edit?: EditOf,
  partly: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): { readonly merged?: Uint8Array | undefined; readonly laid?: Uint8Array } {
  const opened = own === undefined ? undefined : openSetExecutionIndex(own);
  if (own === undefined || opened === undefined || tests.size + partly.size === 0) return { merged: milestone };
  const index = decodeSetExecutionIndex(own);
  // Crossings name a case by its position, so the kept cases are renumbered.
  const at = new Map<number, number>();
  const cases = index.tests.filter((test, position) => {
    if (!keptCase(test, tests, partly)) return false;
    at.set(position, at.size);
    return true;
  });
  // A module no kept case entered keeps the milestone's layout of it. One that
  // is kept keeps its regions in place, so the owners it recorded still hold;
  // they are carried by place, as two cuts of one file can stand side by side.
  const kept = index.modules.flatMap((module, place) => {
    const blocks = module.blocks.map((block) => ({
      ...block,
      crossings: block.crossings.flatMap((crossing) => {
        const test = at.get(crossing.test);
        return test === undefined ? [] : [{ ...crossing, test }];
      }),
    }));
    return blocks.some((block) => block.crossings.length > 0) ? [{ module: { ...module, blocks }, owner: opened.modules[place]?.owner, place }] : [];
  });
  // A kept case's lines and visits name its modules by place, so they follow the kept modules.
  const columns = openSetColumns(own);
  const moved = new Map(kept.map(({ place }, to) => [place, to]));
  const follow = (held: CaseLines): CaseLines => movedLines(held, (place) => moved.get(place));
  const lines = [...at.keys()].map((position) => {
    const held = linesOf(columns?.testLines, position);
    return held && follow(held);
  });
  const visits = [...at.keys()].map((position) => {
    const held = visitsOf(columns?.testVisits, position);
    return held && { ...held, on: follow(held.on) };
  });
  const fresh = encodeAsSetExecutionIndex({ tests: cases, modules: kept.map(({ module }) => module) }, kept.map(({ owner }) => owner), { lines, visits });
  const files = [...tests];
  return { merged: layerCaseIndex(milestone, fresh, { ran: [...files, ...partly.keys()], finished: files, before: false }, edit).merged, laid: fresh };
}

/**
 * The Eyes section once the record stands on the milestone: the journals of
 * the cases of `tests`, and those `partly` names, are the record's own, as a
 * run of them would have laid them, and every other case's are the
 * milestone's. A case the repinned index no longer holds has none, and a
 * section that does not read is none.
 */
function repinnedEyes(
  milestone: Uint8Array | undefined,
  own: { readonly index?: Uint8Array; readonly eyes?: Uint8Array },
  merged: Uint8Array | undefined,
  tests: ReadonlySet<string>,
  partly: ReadonlyMap<string, ReadonlySet<string>>,
): Uint8Array | undefined {
  const index = merged === undefined ? undefined : openSetExecutionIndex(merged);
  if (index === undefined) return undefined;
  const ran = own.index === undefined || openSetExecutionIndex(own.index) === undefined
    ? []
    : decodeSetExecutionIndex(own.index).tests.filter((test) => keptCase(test, tests, partly)).map((test) => test.id);
  const ours = new Set(ran);
  const held = readableEyes(own.eyes);
  const fresh = held === undefined ? undefined : {
    watched: held.watched.filter((id) => ours.has(id)),
    journals: held.journals.filter((row) => ours.has(row.case)),
  };
  return layEyes(milestone, fresh, () => index.tests.map((test) => test.id), ran);
}

/**
 * The runs record once the record stands on `record`: the runs at its commit
 * as they were, for the tests it keeps, its change now starting at the new
 * milestone, each kept test standing where the record placed it, beside the
 * runs that ran it in part since, and every other test where the run that
 * published the record left it (`published`, which a fetch keeps beside the
 * snapshot): landed at the milestone, or standing where that record says, and
 * at the milestone where it says nothing. A kept test the record places
 * nowhere stands where its runs started, assumed, and with no start either the
 * record says nothing of where its tests stand.
 */
function repinnedRuns(
  held: CommitRuns | undefined,
  commit: string | undefined,
  record: LastFetched,
  published: CommitRuns | undefined,
  recorded: readonly string[],
  kept: ReadonlySet<string>,
): CommitRuns | undefined {
  if (held === undefined) return undefined;
  // The install and texts the record kept were measured at the commit it
  // named; moved to another, which repairs a runs record a crash left naming
  // another, they would be compared from the wrong one, so they are dropped
  // and compared from the new commit.
  const moved = commit !== undefined && commit !== held.commit;
  const landings = held.landings.flatMap((landing): Landing[] => {
    const files = landing.files.filter((file) => kept.has(file));
    const part = partlyIn(landing, (file) => kept.has(file));
    if (files.length === 0 && part.partly === undefined) return [];
    const { partly: _part, cases: _cases, installed, texts, ...rest } = landing;
    return [{
      ...rest,
      files,
      ...part,
      ...(moved || installed === undefined ? {} : { installed }),
      ...(moved || texts === undefined ? {} : { texts }),
    }];
  });
  const here = new Set(whatLanded(landings).files);
  // One entry per stand; a stand's time is the one run's that put it there.
  // Two records may hold a stand of one run: its files and what it ran in part are both kept.
  type Group = { readonly stand: StandingEntry; readonly files: string[]; readonly partly: Map<string, readonly string[] | undefined> };
  const groups = new Map<string, Group>();
  const standAt = ({ partly, cases, ...stand }: StandingEntry, files: readonly string[]): void => {
    const group: Group = groups.get(standKey(stand)) ?? { stand, files: [], partly: new Map() };
    group.files.push(...files);
    for (const file of partly ?? []) group.partly.set(file, cases?.[file]);
    groups.set(standKey(stand), group);
  };
  // The ledger says which tests are this checkout's, and the runs record where
  // each stands and what it ran on there: a run that ran one in part left it
  // where it stood, and stays beside it.
  const carry = (standing: readonly StandingEntry[] | undefined, take: (file: string) => boolean, ours: (file: string) => boolean): string[] =>
    (standing ?? []).flatMap((entry) => {
      const { files: its, partly: _part, cases: _cases, ...stand } = entry;
      const files = its.filter(take);
      standAt({ ...stand, files: [], ...partlyIn(entry, ours) }, files);
      return files;
    });
  const placed = new Set(carry(held.standing, (file) => kept.has(file), (file) => kept.has(file)));
  const others = new Set(recorded.filter((file) => !kept.has(file)));
  const milestone = new Set(others);
  // A test the record landed stands at its commit, whatever its standing says;
  // the landings are laid after the standing all the same, being later runs, so
  // the stands stay earliest first.
  const landed = (published?.landings ?? []).map((landing) => [landing, landing.files.filter((one) => milestone.delete(one))] as const);
  // A record that did not run every test says where the others stand, and
  // they keep that stand: moved to its commit, the change since would be
  // charged to nobody.
  carry(published?.standing, (one) => milestone.delete(one), (one) => others.has(one));
  for (const [landing, files] of landed) {
    // A run that landed a test in part at the milestone stays beside wherever the test stands.
    standAt({ commit: record.commit, files: [], ...ranOn(landing), ...landedOf(landing), ...partlyIn(landing, (one) => others.has(one)) }, files);
  }
  standAt({ commit: record.commit, files: [] }, [...milestone]);
  // Where the record cannot place a kept test, it stands where the runs started,
  // assumed, and with no start the record does not say (`commit-runs.ts`).
  const unplaced = [...kept].filter((file) => !here.has(file) && !placed.has(file));
  if (held.over !== undefined) standAt({ commit: held.over, files: [], assumed: true }, unplaced);
  const known = unplaced.length === 0 || held.over !== undefined;
  // Both records list their stands earliest first; where they share one, the
  // published order holds, and a stand only this checkout holds keeps its place
  // before the next one they share.
  const shared = new Set((published?.standing ?? []).map(standKey));
  const heldOrder = (held.standing ?? []).map(standKey);
  const order: string[] = [];
  let next = 0;
  for (const key of shared) {
    const at = heldOrder.indexOf(key, next);
    if (at >= 0) {
      order.push(...heldOrder.slice(next, at).filter((one) => !shared.has(one)));
      next = at + 1;
    }
    order.push(key);
  }
  order.push(...heldOrder.slice(next).filter((one) => !shared.has(one)));
  const standing = [...new Set([...order, ...groups.keys()])]
    .map((key) => groups.get(key)!)
    .filter(({ files: its, partly }) => its.length > 0 || partly.size > 0)
    .map(({ stand, files: its, partly }) => ({ ...stand, files: [...new Set(its)].sort(codeUnitOrder), ...partOf(partly) }));
  const at = commit ?? held.commit;
  return {
    ...(at === undefined ? {} : { commit: at }),
    over: record.commit,
    latest: held.latest,
    runs: held.runs,
    ...(known ? { standing } : {}),
    landings,
  };
}

/** Whether `older` is an ancestor of `newer` in `root`, or `undefined` when git cannot say. */
function ancestor(root: string, older: string, newer: string): boolean | undefined {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', older, newer], { cwd: root, stdio: 'ignore' });
    return true;
  } catch (error) {
    return (error as { status?: number }).status === 1 ? false : undefined;
  }
}
