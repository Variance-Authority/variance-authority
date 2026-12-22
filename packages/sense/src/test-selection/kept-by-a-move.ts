/**
 * What a checkout's record keeps once it moves to a newer milestone
 * (`milestone-repin.ts`): of each file the checkout ran, the whole of it, the
 * cases whose last run still counts, or nothing.
 *
 * A run made since the milestone counts. So does one that diverged from it, as
 * a rebase leaves the runs before it, where the ledger (`own-layer.ts`) names a
 * verified carry of the file: selection compares that commit with the new tree.
 * Only the checkout's own runs are carried. The runs record also holds the
 * stands the old milestone's record came with, some at commits off its line,
 * and the newer milestone answers for those.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { CommitRuns } from './commit-runs.js';
import type { OwnLayer, OwnState } from './own-layer.js';
import { laidLast, testPlaces, type TestPlace } from './test-places.js';

/** Why the milestone's answer replaces one of the checkout's. */
export type RepinDrop = 'newer-record' | 'no-row' | 'unplaceable' | 'probes';

/** Where a commit stands to the milestone: at it or after it, before it, on another line, or not known. */
export type ToMilestone = 'since' | 'before' | 'apart' | 'unknown';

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
  /** Where each of {@link commitsBehind} stands to the milestone. */
  readonly toMilestone: ReadonlyMap<string, ToMilestone>;
  /** Of those on another line, the ones that descend from the milestone the record stands on now. */
  readonly sincePin: ReadonlySet<string>;
}

/** The commits the files `layer` names were run at, by the ledger and by the runs record: all the decision asks Git about. */
export function commitsBehind({ layer, commit, runs }: Pick<Moving, 'layer' | 'commit' | 'runs'>): ReadonlySet<string> {
  const states = [...layer.ran, ...(layer.cased ?? [])];
  const ours = new Set(states.flatMap((state) => state.files));
  const stands = (runs?.standing ?? []).filter((entry) => [...entry.files, ...(entry.partly ?? [])].some((file) => ours.has(file)));
  return new Set([commit, runs?.commit, runs?.over, ...states.flatMap((state) => [state.commit, ...(state.carriedFrom ?? [])]), ...stands.map((entry) => entry.commit)]
    .filter((at) => at !== undefined));
}

/** What the record keeps of the checkout's runs, and what the milestone answers for instead. */
export interface Kept {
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

export function keptByMove(moving: Moving): Kept {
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
    const named = laidLast(place, file, (run) => counts(run.commit, file));
    // Of a file the runs record says nothing of, the ledger alone answers.
    const finished = place.assumed === true ? place.partly === undefined && why === undefined : counts(place.commit, file);
    if (why !== undefined && !finished && named.size === 0) return why;
    if (finished) rows.add(file);
    // Cases refused above are not this checkout's to keep, though the row of their file is.
    if (finished && !cased.refused.has(file)) whole.add(file);
    else partly.set(file, named);
    return undefined;
  });
  const states = ran.stands.map((state) => withKeptRuns(state, places, (at, file) => counts(at, file) && moving.toMilestone.get(at) === 'apart'));
  return { rows, whole, partly, counts, ran: states, cased: cased.stands, dropped: ran.refused };
}

/** Which runs count for the files of `ledger`, one list of the checkout's ledger. */
function refusalIn(ledger: readonly OwnState[], { layer, sameProbes, toMilestone, sincePin }: Moving): Refusal {
  if (!sameProbes) return () => 'probes';
  const verified = new Set([...layer.ran, ...(layer.cased ?? [])]
    .flatMap((state) => state.carriedFrom ?? [])
    .filter((commit) => ['since', 'apart'].includes(toMilestone.get(commit) ?? 'unknown')));
  const vouched = new Set(ledger.flatMap((state) => (state.carriedFrom?.some((commit) => verified.has(commit)) === true ? state.files : [])));
  // The checkout ran at the commits its ledger names, and at others since its pin.
  const listed = new Set(ledger.map((state) => state.commit));
  return (commit, file) => {
    const stands = toMilestone.get(commit);
    if (stands === 'since') return undefined;
    if (stands === 'before') return 'newer-record';
    const carried = stands === 'apart' && vouched.has(file) && (verified.has(commit) || listed.has(commit) || sincePin.has(commit));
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
