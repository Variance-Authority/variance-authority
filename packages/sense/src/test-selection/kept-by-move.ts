/**
 * Whether a checkout's record moves onto a newer milestone, and what it says
 * then: what it keeps of its own runs, the commit it names, and its runs record.
 * Decided from the ledger, both runs records, and what git said of the commits
 * `commitsOf` names. `milestone-repin.ts` reads them, asks git, and applies the
 * answer.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { CommitRuns, StandingEntry } from './commit-runs.js';
import { partlyIn, partOf, whatLanded, type Landing } from './landings.js';
import type { OwnLayer, OwnState, Pinned } from './own-layer.js';
import { landedOf, ranOn, standKey } from './standing-after.js';
import { lastRunsOf, testPlaces } from './test-places.js';

/** Why the milestone's answer replaces one of the checkout's. */
export type RepinDrop = 'newer-record' | 'no-row' | 'unplaceable' | 'probes';

/** Why a record stays on the milestone it stands on. */
export type MoveRefusal =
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
  | 'unknown';

/** Why a record with this ledger does not move `to` a milestone, wherever their commits stand; `undefined` when that decides. */
export function moveRefused(layer: OwnLayer | undefined, to: Pinned): MoveRefusal | undefined {
  const pinned = layer?.pinned;
  if (pinned === undefined) return 'unpinned';
  // A whole record at the pinned commit replaces the partial one the pin stands on.
  if (pinned.commit === to.commit && (pinned.partial !== true || to.partial === true)) return 'current';
  return pinned.mainline === to.mainline ? undefined : 'other-mainline';
}

/** Why the record does not move, from whether HEAD holds the milestone and whether the milestone holds the pin. */
export function offLine(inHead: boolean | undefined, holdsPin: boolean | undefined): MoveRefusal | undefined {
  if (inHead === undefined) return 'unknown';
  if (!inHead) return 'not-ancestor';
  if (holdsPin === undefined) return 'unknown';
  return holdsPin ? undefined : 'behind';
}

/**
 * What Git says of a commit in a move. Each is `undefined` when Git cannot say,
 * and may be when the one before it is not `false`, which settles the commit.
 */
export interface Ancestry {
  readonly holdsMilestone: boolean | undefined;
  readonly inMilestone: boolean | undefined;
  readonly holdsPin: boolean | undefined;
}

/** Where a commit stands to the milestone: at it or after it, before it, on another line, or not known. */
type ToMilestone = 'since' | 'before' | 'apart' | 'unknown';

/** A checkout's record about to move, and what Git says of the commits its runs were made at. */
export interface Moving {
  readonly layer: OwnLayer;
  /** The commit the record names. */
  readonly commit: string | undefined;
  readonly runs: CommitRuns | undefined;
  /** The test files the record holds a row of. */
  readonly tests: readonly string[];
  /** Whether the milestone was recorded under the record's probes: rows and cases move only with them. */
  readonly sameProbes: boolean;
  /** The milestone moved onto: its commit, every test it holds, and the runs record it came with. */
  readonly to: { readonly commit: string; readonly tests: readonly string[]; readonly runs: CommitRuns | undefined };
  /** Of each commit {@link commitsOf} names. */
  readonly git: ReadonlyMap<string, Ancestry>;
  /** Whether the clone's history is cut, so that Git's "not an ancestor" may be wrong. */
  readonly shallow: boolean;
}

/** The commits {@link keptByMove} places: the ledger's, and those the record says a file of it ran at. */
export function commitsOf({ layer, commit, runs }: Pick<Moving, 'layer' | 'commit' | 'runs'>): ReadonlySet<string> {
  const ran = new Set(layer.ran.flatMap((state) => state.files));
  const stands = (runs?.standing ?? []).filter((entry) => [...entry.files, ...(entry.partly ?? [])].some((file) => ran.has(file)));
  return new Set([
    ...[...layer.ran, ...(layer.cased ?? [])].flatMap((state) => [state.commit, ...(state.carriedFrom ?? [])]),
    ...[commit, runs?.commit, runs?.over].filter((at) => at !== undefined),
    ...stands.map((entry) => entry.commit),
  ]);
}

/** What the record keeps of the checkout's runs, and what the milestone answers for instead. */
export interface Kept {
  /** The files kept with every case: a run that counts finished them, or landed only their cases. */
  readonly whole: ReadonlySet<string>;
  /** Of each other file kept, the cases whose last run counts. */
  readonly partly: ReadonlyMap<string, ReadonlySet<string>>;
  /** The ledger of what is kept: rows, and the cases landed without one. */
  readonly ran: readonly OwnState[];
  readonly cased: readonly OwnState[];
  /** The files whose rows the milestone replaced, with why. */
  readonly dropped: ReadonlyMap<string, RepinDrop>;
  /** The commit the record names. */
  readonly commit: string;
  /** Its runs record; none when it had none. */
  readonly runs: CommitRuns | undefined;
}

/** What {@link runsAfter} is told is kept. */
interface KeptRuns {
  /** Every file kept of the ledger's rows, in whole or in part. */
  readonly files: readonly string[];
  /** The files whose row stands where the checkout's own run finished them. */
  readonly rows: ReadonlySet<string>;
  /** The runs record's landings and stands with only what is kept of each, and none of which nothing is. */
  readonly landings: readonly Landing[];
  readonly standing: readonly StandingEntry[];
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
export function keptByMove(moving: Moving): Kept {
  const { layer, commit, runs, tests, to } = moving;
  const toMilestone = (at: string): ToMilestone => standsTo(at, moving);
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
  // The ledger names one commit for each file, and the next move's pin is newer
  // than the runs a carried file was kept from, so only their names tell them
  // from the milestone's.
  const states = ran.stands.map((state) => {
    if (state.carriedFrom === undefined) return state;
    const from = state.files.flatMap((file) => {
      const place = places.get(file);
      return place === undefined ? [] : [place, ...(place.partly ?? [])]
        .flatMap(({ commit: at }) => (at !== undefined && counts(at, file) && toMilestone(at) === 'apart' ? [at] : []));
    });
    return { ...state, carriedFrom: [...new Set([...state.carriedFrom, ...from])].sort(codeUnitOrder) };
  });
  // What is kept of one run at `at`: the files it finished whose rows stand, and of those it ran in part the cases kept.
  const keptOf = <Run extends Landing | StandingEntry>({ partly: part, cases, ...run }: Run, at: string | undefined) => {
    const its = new Map<string, readonly string[] | undefined>();
    for (const file of part ?? []) {
      const named = partly.get(file);
      if (whole.has(file)) its.set(file, cases?.[file]);
      else if (named !== undefined && counts(at, file)) its.set(file, (cases?.[file] ?? []).filter((id) => named.has(id)));
    }
    const files = run.files.filter((file) => rows.has(file));
    return files.length === 0 && its.size === 0 ? [] : [{ ...run, files, ...partOf(its) }];
  };
  const landings = (runs?.landings ?? []).flatMap((landing) => keptOf(landing, runs?.commit));
  const standing = (runs?.standing ?? []).flatMap((entry) => keptOf(entry, entry.commit));
  // The record names a commit its rows were cut at: this checkout's last run's
  // while it keeps a test that run left there, else the milestone's, and every
  // test it keeps from an earlier run stands where that run left it. A commit
  // none of them ran at would charge each test the change between that commit
  // and the milestone, which none of them saw.
  const named = states.find((state) => state.commit === commit)?.commit ?? to.commit;
  // A run that landed only cases landed all of its files', so it keeps those a
  // later run in part did not name. The runs record does not list it, so it dates none.
  const alone = new Set(cased.stands.flatMap((state) => state.files));
  return {
    whole: new Set([...whole, ...alone]), partly: new Map([...partly].filter(([file]) => !alone.has(file))),
    ran: states, cased: cased.stands, dropped: ran.refused, commit: named,
    runs: runsAfter(runs, named, to, { files: [...whole, ...partly.keys()], rows, landings, standing }),
  };
}

/** Where the commit `at` stands to the milestone the record moves onto. */
function standsTo(at: string, { git, shallow }: Pick<Moving, 'git' | 'shallow'>): ToMilestone {
  const said = git.get(at);
  if (said?.holdsMilestone === true) return 'since';
  if (said?.inMilestone === true) return 'before';
  // A negative ancestry check in a shallow clone can hide an older ancestor.
  return said?.holdsMilestone === undefined || said.inMilestone === undefined || shallow ? 'unknown' : 'apart';
}

/** Which runs count for the files of `ledger`, one list of the checkout's ledger. */
function refusalIn(ledger: readonly OwnState[], moving: Moving): Refusal {
  const { layer, git } = moving;
  if (!moving.sameProbes) return () => 'probes';
  const verified = new Set([...layer.ran, ...(layer.cased ?? [])]
    .flatMap((state) => state.carriedFrom ?? [])
    .filter((commit) => ['since', 'apart'].includes(standsTo(commit, moving))));
  const vouched = new Set(ledger.flatMap((state) => (state.carriedFrom?.some((commit) => verified.has(commit)) === true ? state.files : [])));
  // The checkout ran at the commits its ledger names, and at others since its pin.
  const listed = new Set(ledger.map((state) => state.commit));
  return (commit, file) => {
    const stands = standsTo(commit, moving);
    if (stands === 'since') return undefined;
    if (stands === 'before') return 'newer-record';
    const carried = stands === 'apart' && vouched.has(file) && (verified.has(commit) || listed.has(commit) || git.get(commit)?.holdsPin === true);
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
 * The runs record once the record stands on the milestone `to`, its change starting there:
 * a file the checkout keeps whole stands where its own runs left it, and every
 * other where the run that published the milestone left it, or at the milestone's
 * commit where that says nothing, with the checkout's partial runs that still
 * count beside it, naming only the cases kept from them. A kept file neither
 * places stands where the checkout's runs started, assumed; with no start either
 * the record says nothing of where its tests stand.
 */
function runsAfter(
  held: CommitRuns | undefined,
  commit: string,
  to: Moving['to'],
  { files: kept, rows, landings: own, standing: stood }: KeptRuns,
): CommitRuns | undefined {
  if (held === undefined) return undefined;
  // The install and texts the record kept were measured at the commit it
  // named; moved to another, which repairs a runs record a crash left naming
  // another, they would be compared from the wrong one, so they are dropped
  // and compared from the new commit.
  const moved = commit !== held.commit;
  const landings = own.map(({ installed, texts, measuredOnly, ...landing }): Landing => ({
    ...landing,
    ...(moved || installed === undefined ? {} : { installed }),
    ...(moved || texts === undefined ? {} : { texts }),
    ...(moved || measuredOnly === undefined ? {} : { measuredOnly }),
  }));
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
  const others = new Set(to.tests.filter((file) => !rows.has(file)));
  const milestone = new Set(others);
  // A test the record landed stands at its commit, whatever its standing says;
  // the landings are laid after the standing all the same, being later runs, so
  // the stands stay earliest first.
  const landed = (to.runs?.landings ?? []).map((landing) => [landing, landing.files.filter((one) => milestone.delete(one))] as const);
  // A record that did not run every test says where the others stand, and
  // they keep that stand: moved to its commit, the change since would be
  // charged to nobody.
  for (const entry of to.runs?.standing ?? []) {
    const { partly: _part, cases: _cases, ...stand } = entry;
    standAt({ ...stand, files: [], ...partlyIn(entry, (one) => others.has(one)) }, entry.files.filter((one) => milestone.delete(one)));
  }
  for (const [landing, files] of landed) {
    // A run that landed a test in part at the milestone stays beside wherever the test stands.
    standAt({ commit: to.commit, files: [], ...ranOn(landing), ...landedOf(landing), ...partlyIn(landing, (one) => others.has(one)) }, files);
  }
  standAt({ commit: to.commit, files: [] }, [...milestone]);
  // The checkout's runs come after the milestone's, whose cases theirs replaced.
  const placed = new Set([...others, ...whatLanded(landings).files]);
  for (const { files, ...entry } of stood) {
    standAt({ ...entry, files: [] }, files);
    for (const file of files) placed.add(file);
  }
  // Where the record cannot place a kept test, it stands where the runs started,
  // assumed, and with no start the record does not say (`commit-runs.ts`).
  const unplaced = kept.filter((file) => !placed.has(file));
  if (held.over !== undefined) standAt({ commit: held.over, files: [], assumed: true }, unplaced);
  const known = unplaced.length === 0 || held.over !== undefined;
  const standing = [...groups.values()]
    .filter(({ files, partly: part }) => files.length > 0 || part.size > 0)
    .map(({ stand, files, partly: part }) => ({ ...stand, files: [...new Set(files)].sort(codeUnitOrder), ...partOf(part) }));
  return {
    commit,
    over: to.commit,
    latest: held.latest,
    runs: held.runs,
    ...(known ? { standing } : {}),
    landings,
  };
}
