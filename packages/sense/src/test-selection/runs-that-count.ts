/**
 * Which runs of a checkout still count once its record moves to a newer
 * milestone (`milestone-repin.ts`).
 *
 * A run made since the milestone counts. So does one that diverged from it, as
 * a rebase leaves the runs before it, where the ledger (`own-layer.ts`) names a
 * verified carry of the file: selection compares that commit with the new tree.
 * Only the checkout's own runs are carried. The runs record also holds the
 * stands the old milestone's record came with, some at commits off its line,
 * and the newer milestone answers for those.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { OwnLayer, OwnState } from './own-layer.js';
import type { TestPlace } from './test-places.js';

/** Whether `older` is an ancestor of `newer`; `undefined` when Git cannot say. */
export type IsAncestor = (older: string, newer: string) => boolean | undefined;

/** Why a run at `commit` does not count for `file`: the milestone is newer, or Git cannot place the run; absent when it counts. */
export type RunRefusal = (commit: string, file: string) => 'newer-record' | 'unplaceable' | undefined;

/** {@link RunRefusal} at `milestone` by the states of one list of the ledger `layer`, for the checkout at `root`. */
export function runRefusals(root: string, layer: OwnLayer, milestone: string, isAncestor: IsAncestor): (states: readonly OwnState[]) => RunRefusal {
  const carried = new Set([...layer.ran, ...(layer.cased ?? [])].flatMap((state) => state.carriedFrom ?? []));
  // A negative ancestry check in a shallow clone can hide an older ancestor.
  const verified = carried.size === 0 ||
    execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: root, encoding: 'utf8' }).trim() !== 'false'
    ? new Set<string>()
    : new Set([...carried].filter((commit) => refusedStand(isAncestor, commit, milestone, true) === undefined));
  return (states) => {
    const vouched = new Set(states.flatMap((state) => (state.carriedFrom?.some((commit) => verified.has(commit)) === true ? state.files : [])));
    // The checkout ran at the commits its ledger names, and at others since its pin.
    const listed = new Set(states.map((state) => state.commit));
    const own = (commit: string): boolean =>
      verified.has(commit) || listed.has(commit) || (layer.pinned !== undefined && isAncestor(layer.pinned.commit, commit) === true);
    return (commit, file) => refusedStand(isAncestor, commit, milestone, vouched.has(file) && own(commit));
  };
}

/**
 * `state` with the diverged commits of the runs its files were kept from. The
 * ledger names one commit for each file, and the next move's pin is newer than
 * these runs, so only their names tell them from the milestone's.
 */
export function withKeptRuns(state: OwnState, places: ReadonlyMap<string, TestPlace>, milestone: string, isAncestor: IsAncestor, refused: RunRefusal): OwnState {
  if (state.carriedFrom === undefined) return state;
  const kept = state.files.flatMap((file) => {
    const place = places.get(file);
    return place === undefined ? [] : [place, ...(place.partly ?? [])].flatMap(({ commit }) =>
      commit !== undefined && refused(commit, file) === undefined && isAncestor(milestone, commit) === false ? [commit] : []);
  });
  return { ...state, carriedFrom: [...new Set([...state.carriedFrom, ...kept])].sort(codeUnitOrder) };
}

/**
 * Keep observations made since the milestone and verified divergent commits.
 * Older observations and observations Git cannot place read the milestone.
 */
function refusedStand(isAncestor: IsAncestor, commit: string, milestone: string, canPlaceCarried: boolean): ReturnType<RunRefusal> {
  const followsMilestone = isAncestor(milestone, commit);
  if (followsMilestone === true) return undefined;
  if (followsMilestone === undefined) return 'unplaceable';
  const precedesMilestone = isAncestor(commit, milestone);
  if (precedesMilestone === true) return 'newer-record';
  return precedesMilestone === false && canPlaceCarried ? undefined : 'unplaceable';
}

/** Whether `older` is an ancestor of `newer` in `root`, or `undefined` when Git cannot say. */
export function ancestor(root: string, older: string, newer: string): boolean | undefined {
  try {
    execFileSync('git', ['merge-base', '--is-ancestor', older, newer], { cwd: root, stdio: 'ignore' });
    return true;
  } catch (error) {
    return (error as { status?: number }).status === 1 ? false : undefined;
  }
}
