// compass: variance-authority.reach
/**
 * The moves between a function's states, read from its cases' stories: which
 * of the states `statesOf` found one mounted component went between, and which
 * no case took it between. A component's own `handed` note says its instance
 * and render, `#3.2`, so a move is two renders of one instance in a row that
 * stand in different states. A plain call is numbered as a render of the object
 * it was handed where a guard reads below it (`statesOf`'s). Two components
 * mounted apart are two starts and no move, and a call of neither is no part of
 * one. A render React
 * began and dropped is a render here: its note says nothing of the commit.
 * A move the stories do not settle, because a render was lost or its instance is
 * not known, is not called unmade.
 */

import type { Rendered } from '../story/rendered.js';
import type { StateOutcomes } from './grow-states.js';

/** A change of state, from one render of an instance to its next. */
export interface StateMove {
  readonly from: StateOutcomes;
  readonly to: StateOutcomes;
}

/** The moves, where calls that say their instance show two states whole. */
export interface ReadMoves<Case = string> {
  /** Each move an instance made, with the cases it did in, in the order they were read. */
  readonly made: readonly (StateMove & { readonly cases: readonly Case[] })[];
  /** The moves between two states instances were in that none made, no more than the limit, in the order the states were reached. */
  readonly missing: readonly StateMove[];
  /** How many moves no instance made, those `missing` leaves out counted. */
  readonly unmade: number;
  /** How many moves no story shows made, and a render one lost, cut short or told two ways, or calls of no known instance, may have made. */
  readonly undecided: number;
  /** How many calls say no instance, so no move is read of them. */
  readonly unread: number;
}

/** The moves, or only how many calls were left unread, where none could be read. */
export type StateMoves<Case = string> = ReadMoves<Case> | { readonly unread: number };

/** One call: the state it reached, and the instance and render it says it is of. */
export interface StateCall {
  readonly rendered: Rendered | undefined;
  readonly outcomes: StateOutcomes;
  /** For a plain call numbered by the object it was handed, the axes below that object: a step none of them changed in is not known to be the object's. */
  readonly own?: readonly number[];
}

/** One case's calls. */
export interface StateCalls {
  readonly case: string;
  readonly calls: readonly StateCall[];
  /** The story dropped visits or notes, so the case may have made any move. */
  readonly partial?: boolean;
}

/** The moves in `stories` between the states in `reached`. Nothing where that holds fewer than two. */
export function movesOf(reached: readonly StateOutcomes[], stories: readonly StateCalls[], limit: number): StateMoves | undefined {
  if (reached.length < 2) return undefined;
  const unread = stories.reduce((count, { calls }) => count + calls.filter((call) => call.rendered === undefined).length, 0);
  const calls = stories.reduce((count, story) => count + story.calls.length, 0);
  const read = stories.map((story) => ({ ...story, ...instancesOf(story.calls) }));
  // A state only a call of no known instance reached is none a component was in: React itself calls one to word a warning.
  const stood = new Set(read.flatMap(({ instances, told }) => [...instances.flat().map(([, outcomes]) => outcomes), ...told.flat()].map((outcomes) => JSON.stringify(outcomes))));
  const whole = reached.filter((outcomes) => !outcomes.includes(null) && stood.has(JSON.stringify(outcomes)));
  if (whole.length < 2) return { unread: calls };

  const made = new Map<string, StateMove & { readonly cases: Set<string> }>();
  const unclear = new Map<string, StateMove>();
  const doubt = (from: StateOutcomes, to: StateOutcomes): void => void unclear.set(pair(from, to), { from, to });
  const any = reached[0]!.map(() => null);
  for (const story of read) {
    if (story.partial === true) doubt(any, any);
    // Calls of no known instance may be one component's, in any order, and renders of an instance the case knows.
    const loose = [...new Map(story.calls.flatMap(({ rendered, outcomes }) => (rendered === undefined ? [[JSON.stringify(outcomes), outcomes] as const] : []))).values()];
    const known = loose.length === 0 ? [] : [...new Map(story.instances.flat().map(([, outcomes]) => [JSON.stringify(outcomes), outcomes] as const)).values()];
    for (const from of loose) {
      for (const to of [...loose, ...known]) {
        doubt(from, to);
        doubt(to, from);
      }
    }
    // A render told in two states was two renders the props did not tell apart, in an order a folded route does not keep.
    for (const tellings of story.told) {
      for (const from of tellings) for (const to of tellings) if (from !== to) doubt(from, to);
    }
    for (const { from, to, own } of story.instances.flatMap((renders, index) => stepsOf(renders).map((step) => ({ ...step, own: story.owns[index] })))) {
      const key = pair(from, to);
      if (from.includes(null) || to.includes(null)) doubt(from, to);
      // An object whose own paths stayed where they were may not be what moved: a config handed beside the state.
      else if (own !== undefined && own.every((axis) => from[axis] === to[axis])) doubt(from, to);
      else if (key !== pair(to, from)) {
        const move = made.get(key) ?? made.set(key, { from, to, cases: new Set() }).get(key)!;
        move.cases.add(story.case);
      }
    }
  }

  const missing: StateMove[] = [];
  const steps = [...unclear.values()];
  let undecided = 0;
  for (const from of whole) {
    // With every step clear the rest are counted, not looked at, so the limit bounds the work.
    if (steps.length === 0 && missing.length >= limit) break;
    for (const to of whole) {
      if (from === to || made.has(pair(from, to))) continue;
      if (steps.some((step) => fits(step.from, from) && fits(step.to, to))) undecided += 1;
      else if (missing.length < limit) missing.push({ from, to });
    }
  }
  return { made: [...made.values()].map((move) => ({ ...move, cases: [...move.cases] })), missing, unmade: whole.length * (whole.length - 1) - made.size - undecided, undecided, unread };
}

/**
 * A story's renders by instance, each instance's by number: a folded route gathers a loop's passes, so the notes do not
 * stand in the order they were said. A component called again with the same props, or that calls itself, tells one
 * render more than once, and what the tellings do not agree on is not known. A render of the component's own state keeps
 * its props, so its number is the last one's too: `told` holds each render's tellings where they disagree, and `owns`
 * each instance's own axes where it is an object a plain call was handed.
 */
function instancesOf(calls: readonly StateCall[]): {
  readonly instances: readonly (readonly [number, StateOutcomes])[][];
  readonly told: readonly (readonly StateOutcomes[])[];
  readonly owns: readonly (readonly number[] | undefined)[];
} {
  const instances = new Map<string, Map<number, Map<string, StateOutcomes>>>();
  const owns = new Map<string, readonly number[]>();
  for (const { rendered, outcomes, own } of calls) {
    if (rendered === undefined) continue;
    if (own !== undefined) owns.set(rendered.instance, own);
    const renders = instances.get(rendered.instance) ?? instances.set(rendered.instance, new Map()).get(rendered.instance)!;
    const tellings = renders.get(rendered.render) ?? renders.set(rendered.render, new Map()).get(rendered.render)!;
    tellings.set(JSON.stringify(outcomes), outcomes);
  }
  const merged = (tellings: readonly StateOutcomes[]): StateOutcomes =>
    tellings.reduce((told, outcomes) => told.map((went, axis) => (went === outcomes[axis] ? went : null)));
  return {
    instances: [...instances.values()].map((renders) =>
      [...renders].map(([render, tellings]) => [render, merged([...tellings.values()])] as const).sort(([a], [b]) => a - b)),
    owns: [...instances.keys()].map((instance) => owns.get(instance)),
    told: [...instances.values()].flatMap((renders) => [...renders.values()].filter((tellings) => tellings.size > 1).map((tellings) => [...tellings.values()])),
  };
}

/**
 * Each step from a render to the next. One the story does not hold, between two it does or in front of its first, as of
 * a component an earlier case mounted, may have stood in any state; two of them in a row say no more than three.
 */
function stepsOf(renders: readonly (readonly [number, StateOutcomes])[]): readonly StateMove[] {
  return renders.flatMap(([render, to], index) => {
    const [before, from] = renders[index - 1] ?? [0];
    const lost = Array.from({ length: Math.min(render - before - 1, 2) }, () => to.map(() => null));
    const stood = [...(from === undefined ? [] : [from]), ...lost, to];
    return stood.slice(1).map((next, at) => ({ from: stood[at]!, to: next }));
  });
}

/** Whether a render shown in part may have stood in `state`. */
function fits(shown: StateOutcomes, state: StateOutcomes): boolean {
  return shown.every((went, axis) => went === null || went === state[axis]);
}

function pair(from: StateOutcomes, to: StateOutcomes): string {
  return JSON.stringify([from, to]);
}
