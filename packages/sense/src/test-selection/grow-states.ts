// compass: variance-authority.reach
/**
 * A function's arguments as a state machine, read from its cases' stories:
 * the states section of `variance grow --function`. A call's state is where
 * each of the function's guards would send what it was handed, guards in line
 * order; the states its calls reached are the existing ones. The possible ones
 * are every combination of the ways each parameter's guards can go together, as
 * a handed value or a class no case handed (`offered`) sends them; each one
 * no call reached is a gap, named with the reached case it is fewest parameters
 * from and what to hand that case to take it there. A path below a parameter is
 * an axis as the parameter is: an object handed again holds a state of its own.
 * Which of the reached states one component instance, or one object handed to
 * plain calls, moved between is `movesOf`'s. Nothing here reads a file.
 */

import { renderedOf, type Rendered } from '../story/rendered.js';
import { movesOf, type StateCall, type StateCalls, type StateMoves } from './grow-moves.js';
import { BINDING, handedOf } from './grow-values-notes.js';
import { guardText, outcome } from './grow-values-outcome.js';
import { offered } from './grow-values-candidates.js';
import { REFERENCE, THROWS, classOf, valueOf, type HandedCandidate } from './grow-values-classes.js';
import type { HandedNotes, ParameterGuard } from './grow-values.js';

/** One guard a state is read by. */
export interface StateAxis {
  readonly line: number;
  readonly guard: string;
}

/**
 * Where each axis's guard would send a call, in the axes' order: `truthy` or `falsy`, `nullish` or `held`, `true` or
 * `false`, `throws`; `null` where the call's note does not show what the guard reads.
 */
export type StateOutcomes = readonly (string | null)[];

/** A state some call reached, and the cases whose calls did, in the order they were read. */
export interface ReachedState {
  readonly outcomes: StateOutcomes;
  readonly cases: readonly string[];
}

/** A state the guards allow that no call reached: `like` the first case of the nearest reached state, `but` handed these. */
export interface MissingState {
  readonly outcomes: StateOutcomes;
  readonly like: string;
  /**
   * The parameters to hand otherwise, in the axes' order, each with what sends its guards this state's way: a class
   * that sends them no other way, else a value a case handed, as its note shows it.
   */
  readonly but: readonly { readonly name: string; readonly value: string }[];
}

export interface ArgumentStates {
  /** The guards, by line. */
  readonly axes: readonly StateAxis[];
  /** In the order their first call was read. */
  readonly reached: readonly ReachedState[];
  /**
   * No more than the limit, nearest a reached state first; at one distance, by the reached state they are near in
   * reading order, then by the parameters that differ in guard order.
   */
  readonly missing: readonly MissingState[];
  /** How many states the guards allow that no call reached, those `missing` leaves out counted. */
  readonly unreached: number;
  /** The moves between the reached states, where there are two or more. */
  readonly moves?: StateMoves;
}

/** A way one parameter's guards go together, and what to hand to send them so. */
interface Way {
  readonly value: string;
  readonly outcomes: StateOutcomes;
  /** The value with no path to read, `null` or `undefined`, that sends it, so a path below the parameter may hold nothing. */
  readonly nothing?: string;
  /** Only such a value sends it, so every path below the parameter holds nothing: the call throws on reading one. */
  readonly empty?: true;
  /** A path's way below a parameter that holds nothing, which no guard of the path reads. */
  readonly absent?: true;
}

/**
 * A function's calls as states of its guards: each call one `handed` note of a case, split by the function's
 * `parameters`, read by every guard in line order. Gives the states reached, with their cases; up to `limit` of the states the guards allow that no call
 * reached, nearest first, each with the reached case nearest it and what to hand each parameter that differs; and how
 * many of those there are in all. They are found outward from the states reached and the search stops at the limit,
 * so the limit bounds the work and not only the answer. No guard gives no states.
 */
export function statesOf(
  parameters: readonly string[],
  guards: readonly ParameterGuard[],
  handed: readonly HandedNotes[],
  limit = Infinity,
): ArgumentStates {
  // A guard whose bound varies by case sends no call a way the notes show, so it is no axis.
  const ordered = guards.filter((guard) => guard.test !== 'bound').sort((a, b) => a.line - b.line);
  const axes = ordered.map((guard) => ({ line: guard.line, guard: guardText(guard) }));
  if (ordered.length === 0) return { axes, reached: [], missing: [], unreached: 0 };
  const names = [...new Set(ordered.map((guard) => guard.name))];
  const at = names.map((name) => ordered.flatMap((guard, index) => (guard.name === name ? [index] : [])));

  // A plain call is one object's where it was handed, at the first parameter a guard reads a path below, an object the tap
  // named by its ref: the object carries the state the function branches on, so two calls of it in a row are a move.
  const carrier = parameters.find((name) => ordered.some((guard) => guard.name !== name && BINDING.exec(guard.name)?.[0] === name));
  // The axes below it, which say whether a step between two of its calls was its own.
  const own = ordered.flatMap((guard, axis) => (carrier !== undefined && guard.name !== carrier && BINDING.exec(guard.name)?.[0] === carrier ? [axis] : []));
  const reached = new Map<string, { outcomes: StateOutcomes; cases: Set<string> }>();
  const shown = new Map<string, Set<string>>();
  const stories: StateCalls[] = [];
  for (const { case: one, notes, partial, pages, unordered } of handed) {
    const calls: StateCall[] = [];
    const handings = new Map<string, number>();
    stories.push({ case: one, calls, ...(partial === true ? { partial } : {}) });
    for (const note of notes) {
      const call = handedOf(note, parameters);
      const rendered = renderedOf(note) ?? (pages === true || unordered === true ? undefined : handing(call, handings));
      if (call.size === 0) {
        // A render whose note was cut before it shows a value still happened, in any state.
        if (rendered !== undefined) calls.push({ rendered, outcomes: ordered.map(() => null) });
        continue;
      }
      for (const [name, value] of call) (shown.get(name) ?? shown.set(name, new Set()).get(name)!).add(value);
      const outcomes = ordered.map((guard) => {
        const value = call.get(guard.name);
        return value === undefined ? null : read(guard, { class: classOf(value), ...valueOf(value) });
      });
      calls.push({ rendered, outcomes, ...(rendered !== undefined && renderedOf(note) === undefined ? { own } : {}) });
      const key = JSON.stringify(outcomes);
      const state = reached.get(key) ?? reached.set(key, { outcomes, cases: new Set() }).get(key)!;
      state.cases.add(one);
    }
  }
  // Each object's calls in a case, numbered in the order the story holds them, as a component's renders are.
  function handing(call: ReadonlyMap<string, string>, handings: Map<string, number>): Rendered | undefined {
    const ref = carrier === undefined ? undefined : REFERENCE.exec(call.get(carrier) ?? '')?.[1];
    if (ref === undefined) return undefined;
    const instance = `${carrier}=${ref}`;
    return { instance, render: handings.set(instance, (handings.get(instance) ?? 0) + 1).get(instance)! };
  }
  const states = [...reached.values()].map(({ outcomes, cases }) => ({ outcomes, cases: [...cases] }));
  if (states.length === 0) return { axes, reached: [], missing: [], unreached: 0 };
  const moves = movesOf(states.map((state) => state.outcomes), stories, limit);
  const found = { axes, reached: states, ...(moves === undefined ? {} : { moves }) };

  const held = names.map((name) => waysOf(ordered.filter((guard) => guard.name === name), [...(shown.get(name) ?? [])]));
  // A path below a parameter some way of which holds nothing holds nothing there too: one way more, which reads nothing.
  const base = names.map((name) => names.indexOf(BINDING.exec(name)![0]));
  const ways = held.map((own, k) => (base[k]! >= 0 && base[k] !== k && held[base[k]!]!.some((way) => way.nothing !== undefined) ? [...own, { value: '', outcomes: at[k]!.map(() => null), absent: true as const }] : own));
  // A path is absent where its parameter holds nothing, and holds a way where it holds something; a way of the parameter
  // that both send allows either.
  const fits = (choice: readonly (Way | undefined)[]): boolean =>
    choice.every((way, k) => {
      const of = base[k]! >= 0 && base[k] !== k ? choice[base[k]!] : undefined;
      if (way === undefined || of === undefined) return true;
      if (way.absent === true ? of.nothing === undefined : of.empty === true) return false;
      // One argument: every path below a parameter is absent, or none is.
      return choice.every((other, j) => other === undefined || j === k || base[j] === j || base[j] !== base[k] || (other.absent === true) === (way.absent === true));
    });
  const slice = (outcomes: StateOutcomes, k: number): string => JSON.stringify(at[k]!.map((axis) => outcomes[axis]));
  // The way each reached state went for each parameter, or -1 where its note shows no whole way of it.
  const went = states.map((state) => names.map((_, k) => ways[k]!.findIndex((way) => JSON.stringify(way.outcomes) === slice(state.outcomes, k))));
  const possible = countOf(ways, base);
  const unreached = possible - went.filter((own) => own.every((index) => index >= 0) && fits(own.map((index, k) => ways[k]![index]))).length;

  // What to hand for each name a gap differs in: an absent path is its parameter holding nothing, handed once.
  const handsOf = (differ: readonly number[], picks: readonly Way[]): { name: string; value: string }[] => {
    const hands = new Map<string, string>();
    differ.forEach((k, i) => {
      const pick = picks[i]!;
      if (pick.absent !== true) hands.set(names[k]!, pick.value);
      else if (!differ.includes(base[k]!)) hands.set(names[base[k]!]!, held[base[k]!]!.find((way) => way.nothing !== undefined)!.nothing!);
    });
    return [...hands].map(([name, value]) => ({ name, value }));
  };
  const missing: MissingState[] = [];
  const seen = new Set(reached.keys());
  const wanted = Math.min(limit, unreached);
  for (let far = 1; far <= names.length && missing.length < wanted; far++) {
    for (const [s, state] of states.entries()) {
      // A parameter whose way this state's note does not show is one the gap must hand.
      const must = went[s]!.flatMap((index, k) => (index < 0 ? [k] : []));
      for (const differ of choose(names.length, far)) {
        if (!must.every((k) => differ.includes(k))) continue;
        for (const picks of product(differ.map((k) => ways[k]!.filter((_, index) => index !== went[s]![k])))) {
          const choice = went[s]!.map((index, k) => ways[k]![index]);
          differ.forEach((k, i) => { choice[k] = picks[i]; });
          if (!fits(choice)) continue;
          const outcomes = [...state.outcomes];
          differ.forEach((k, i) => at[k]!.forEach((axis, j) => { outcomes[axis] = picks[i]!.outcomes[j]!; }));
          const key = JSON.stringify(outcomes);
          if (seen.has(key)) continue;
          seen.add(key);
          missing.push({ outcomes, like: state.cases[0]!, but: handsOf(differ, picks) });
          if (missing.length >= wanted) return { ...found, missing, unreached };
        }
      }
    }
  }
  return { ...found, missing, unreached };
}

/** How many choices of one way per name fit: below a way that holds nothing, each path takes its absent way alone. */
function countOf(ways: readonly (readonly Way[])[], base: readonly number[]): number {
  const below = (k: number): number[] => base.flatMap((of, j) => (of === k && j !== k ? [j] : []));
  return ways.reduce((count, own, k) => {
    if (base[k] !== k && base[k]! >= 0) return count;
    const paths = below(k);
    const whole = paths.reduce((product, j) => product * ways[j]!.filter((one) => one.absent !== true).length, 1);
    // A way that holds nothing has its paths absent; one that may hold either has both.
    const per = own.reduce((sum, way) => sum + (way.empty === true ? 1 : way.nothing !== undefined && paths.length > 0 ? 1 + whole : whole), 0);
    return count * per;
  }, 1);
}

/**
 * One parameter's ways: what its handed values send its guards, then what each class no case handed does. A way is
 * said by a class that sends the guards no other way, else by a value handed that sends them so, as its note shows
 * it. A parameter no whole way is shown of has one way, which reads nothing.
 */
function waysOf(own: readonly ParameterGuard[], values: readonly string[]): readonly Way[] {
  const put = offered(values, own);
  const sent: readonly (Omit<HandedCandidate, 'shown'> & { readonly shown?: string })[] = [...put.handed, ...put.unhanded];
  const found = new Map<string, { outcomes: StateOutcomes; sending: (typeof sent)[number][] }>();
  const classes = new Map<string, Set<string>>();
  for (const candidate of sent) {
    const outcomes = own.map((guard) => read(guard, candidate));
    // A way the note does not show the whole of says nothing of where the guards go.
    if (outcomes.includes(null)) continue;
    const key = JSON.stringify(outcomes);
    (found.get(key) ?? found.set(key, { outcomes, sending: [] }).get(key)!).sending.push(candidate);
    (classes.get(candidate.class) ?? classes.set(candidate.class, new Set()).get(candidate.class)!).add(key);
  }
  if (found.size === 0) return [{ value: '', outcomes: own.map(() => null) }];
  return [...found.values()].map(({ outcomes, sending }) => {
    const alone = sending.find((one) => classes.get(one.class)!.size === 1);
    const nothing = sending.find((one) => THROWS.has(one.class))?.class;
    const empty = sending.every((one) => THROWS.has(one.class));
    return {
      value: alone?.class ?? sending.find((one) => one.shown !== undefined)?.shown ?? sending[0]!.class,
      outcomes,
      ...(nothing === undefined ? {} : { nothing }),
      ...(empty ? { empty } : {}),
    };
  });
}

/** Where a guard sends a value, or `null` where the note does not show it. */
function read(guard: ParameterGuard, candidate: Parameters<typeof outcome>[1]): string | null {
  const went = outcome(guard, candidate);
  return went === 'unknown' ? null : went;
}

/** Every choice of one way per parameter, the first parameter's ways varying slowest, one at a time. */
function* product(ways: readonly (readonly Way[])[], from = 0): Generator<readonly Way[]> {
  if (from === ways.length) {
    yield [];
    return;
  }
  for (const way of ways[from]!) for (const rest of product(ways, from + 1)) yield [way, ...rest];
}

/** Every `size` of the indexes below `count`, each ascending, in lexicographic order, one at a time. */
function* choose(count: number, size: number, from = 0): Generator<readonly number[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let index = from; index <= count - size; index++) for (const rest of choose(count, size - 1, index + 1)) yield [index, ...rest];
}
