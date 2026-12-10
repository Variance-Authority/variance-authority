// compass: variance-authority.reach
/**
 * The moves between a function's states, read from its cases' stories: which
 * of the states `statesOf` found one mounted component went between, and which
 * no case took it between. A component's own `handed` note says its instance
 * and render, `#3.2`, so a move is two renders of one instance in a row that
 * stand in different states. Two components mounted apart are two starts and no
 * move, and a call that says no instance is no part of one. A render React
 * began and dropped is a render here: its note says nothing of the commit.
 */

import type { StateOutcomes } from './grow-states.js';

/** A change of state, from one render of an instance to its next. */
export interface StateMove {
  readonly from: StateOutcomes;
  readonly to: StateOutcomes;
}

export interface StateMoves {
  /** Each move an instance made, with the cases it did in, in the order they were read. */
  readonly made: readonly (StateMove & { readonly cases: readonly string[] })[];
  /** The moves between two reached states that no instance made, no more than the limit, in the order the states were reached. */
  readonly missing: readonly StateMove[];
  /** How many moves no instance made, those `missing` leaves out counted. */
  readonly unmade: number;
  /** How many calls say no instance, so no move is read of them; where none says one, every move is unread and none is listed as unmade. */
  readonly unread: number;
}

/** One call: the state it reached, and the note that says so. */
export interface StateCall {
  readonly note: string;
  readonly outcomes: StateOutcomes;
}

const RENDERED = /^handed #(\d+)\.(\d+) /;

/**
 * The moves in `stories`, each one case's calls, between the states in `reached`. Nothing where fewer than two of those
 * are read whole: there is nothing to move between.
 */
export function movesOf(reached: readonly StateOutcomes[], stories: readonly { readonly case: string; readonly calls: readonly StateCall[] }[], limit: number): StateMoves | undefined {
  const whole = reached.filter((outcomes) => !outcomes.includes(null));
  if (whole.length < 2) return undefined;
  const made = new Map<string, StateMove & { readonly cases: string[] }>();
  let read = 0;
  let unread = 0;
  for (const story of stories) {
    const { instances, unknown } = instancesOf(story.calls);
    unread += unknown;
    for (const renders of instances) {
      read += renders.size;
      for (const [render, to] of renders) {
        // A render the story dropped, or shows only part of, may have stood in any state, so nothing is read across it.
        const from = renders.get(render - 1);
        if (from === undefined || from.includes(null) || to.includes(null)) continue;
        const key = pair(from, to);
        if (key === pair(to, from)) continue;
        const move = made.get(key) ?? made.set(key, { from, to, cases: [] }).get(key)!;
        if (!move.cases.includes(story.case)) move.cases.push(story.case);
      }
    }
  }
  if (read === 0) return { made: [], missing: [], unmade: 0, unread };
  const unmade = whole.length * (whole.length - 1) - made.size;
  return { made: [...made.values()], missing: missingOf(whole, made, Math.min(limit, unmade)), unmade, unread };
}

/**
 * A story's calls by instance, each instance's by render in order: a folded route gathers a loop's passes, so the notes
 * do not stand in the order they were said. Two pages of one case number their instances alike, and a render told twice
 * is how that shows, so such an instance is not known.
 */
function instancesOf(calls: readonly StateCall[]): { readonly instances: readonly ReadonlyMap<number, StateOutcomes>[]; readonly unknown: number } {
  const told = new Map<string, [number, StateOutcomes][]>();
  let unknown = 0;
  for (const { note, outcomes } of calls) {
    const [, instance, render] = RENDERED.exec(note) ?? [];
    if (instance === undefined) unknown += 1;
    else (told.get(instance) ?? told.set(instance, []).get(instance)!).push([Number(render), outcomes]);
  }
  const instances: ReadonlyMap<number, StateOutcomes>[] = [];
  for (const renders of told.values()) {
    const ordered = new Map(renders.sort(([a], [b]) => a - b));
    if (ordered.size === renders.length) instances.push(ordered);
    else unknown += renders.length;
  }
  return { instances, unknown };
}

function missingOf(states: readonly StateOutcomes[], made: ReadonlyMap<string, unknown>, wanted: number): readonly StateMove[] {
  const missing: StateMove[] = [];
  for (const from of states) {
    for (const to of states) {
      if (missing.length >= wanted) return missing;
      if (from !== to && !made.has(pair(from, to))) missing.push({ from, to });
    }
  }
  return missing;
}

function pair(from: StateOutcomes, to: StateOutcomes): string {
  return JSON.stringify([from, to]);
}
