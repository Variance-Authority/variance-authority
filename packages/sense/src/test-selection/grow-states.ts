// compass: variance-authority.reach
/**
 * A function's arguments as a state machine, read from its cases' stories:
 * the states section of `variance grow --function`. A call's state is where
 * each of the function's guards sent what it was handed, guards in line order;
 * the states its calls reached are the existing ones. The possible ones are
 * every combination of the ways each parameter's guards can go together, as a
 * handed value or a class no case handed (`candidates`) sends them; each one no
 * call reached is a gap, named with the reached case it is fewest parameters
 * from and the class that would take that case there. Nothing here reads a file.
 */

import { candidates, classOf, guardText, handedOf, outcome, valueOf, type HandedNotes, type ParameterGuard } from './grow-values.js';

/** One guard a state is read by. */
export interface StateAxis {
  readonly line: number;
  readonly guard: string;
}

/**
 * Where each axis's guard sent a call, in the axes' order: `truthy` or `falsy`, `nullish` or `held`, `true` or
 * `false`, `throws`; `null` where the call's note does not show what the guard reads.
 */
export type StateOutcomes = readonly (string | null)[];

/** A state some call reached, and the cases whose calls did, in the order they were read. */
export interface ReachedState {
  readonly outcomes: StateOutcomes;
  readonly cases: readonly string[];
}

/** A state the guards allow that no call reached: `like` the first case of the nearest reached state, `but` handed these classes. */
export interface MissingState {
  readonly outcomes: StateOutcomes;
  readonly like: string;
  /** The parameters to hand otherwise, in the axes' order, each with a class that sends its guards this state's way. */
  readonly but: readonly { readonly name: string; readonly class: string }[];
}

export interface ArgumentStates {
  /** The guards, by line. */
  readonly axes: readonly StateAxis[];
  /** In the order their first call was read. */
  readonly reached: readonly ReachedState[];
  /** Nearest a reached state first, then by the line of the first guard they differ at. */
  readonly missing: readonly MissingState[];
}

/** A way one parameter's guards go together, and the first class that sends them so. */
interface Way {
  readonly class: string;
  readonly outcomes: StateOutcomes;
}

/**
 * A function's calls as states of its guards: each call one `handed` note of a case, read by every guard in line
 * order. Gives the states reached, with their cases, and each state the guards allow that no call reached, with the
 * reached case nearest it and the class to hand each parameter that differs. No guard gives no states.
 */
export function statesOf(guards: readonly ParameterGuard[], handed: readonly HandedNotes[]): ArgumentStates {
  const ordered = [...guards].sort((a, b) => a.line - b.line);
  const axes = ordered.map((guard) => ({ line: guard.line, guard: guardText(guard) }));
  if (ordered.length === 0) return { axes, reached: [], missing: [] };
  const names = [...new Set(ordered.map((guard) => guard.name))];
  const at = (name: string): readonly number[] => ordered.flatMap((guard, index) => (guard.name === name ? [index] : []));

  const reached = new Map<string, { outcomes: StateOutcomes; cases: string[] }>();
  const shown = new Map<string, Set<string>>();
  for (const { case: one, notes } of handed) {
    for (const note of notes) {
      const call = handedOf(note);
      if (call.size === 0) continue;
      for (const [name, value] of call) (shown.get(name) ?? shown.set(name, new Set()).get(name)!).add(value);
      const outcomes = ordered.map((guard) => {
        const value = call.get(guard.name);
        return value === undefined ? null : read(guard, { class: classOf(value), ...valueOf(value) });
      });
      const key = JSON.stringify(outcomes);
      const state = reached.get(key) ?? reached.set(key, { outcomes, cases: [] }).get(key)!;
      if (!state.cases.includes(one)) state.cases.push(one);
    }
  }

  // Each parameter's ways: what its handed values send its guards, then what each class no case handed does.
  const ways = names.map((name) => {
    const own = ordered.filter((guard) => guard.name === name);
    const values = [...(shown.get(name) ?? [])];
    const offered = [
      ...values.map((value) => ({ class: classOf(value), ...valueOf(value) })),
      ...(values.length === 0 ? [] : candidates(new Map(values.map((value) => [classOf(value), undefined])), own)),
    ];
    const found = new Map<string, Way>();
    for (const candidate of offered) {
      const outcomes = own.map((guard) => read(guard, candidate));
      // A way the note does not show the whole of says nothing of where the guards go.
      if (outcomes.includes(null)) continue;
      const key = JSON.stringify(outcomes);
      if (!found.has(key)) found.set(key, { class: candidate.class, outcomes });
    }
    return found.size === 0 ? [{ class: '', outcomes: own.map(() => null) }] : [...found.values()];
  });

  const states = [...reached.values()];
  const missing: (MissingState & { readonly far: number; readonly first: number })[] = [];
  for (const choice of product(ways)) {
    const outcomes: (string | null)[] = Array.from({ length: ordered.length }, () => null);
    names.forEach((name, index) => at(name).forEach((axis, k) => { outcomes[axis] = choice[index]!.outcomes[k]!; }));
    const key = JSON.stringify(outcomes);
    if (reached.has(key)) continue;
    let nearest: { state: ReachedState; differ: number[] } | undefined;
    for (const state of states) {
      const differ = names.flatMap((name, index) => (at(name).some((axis) => state.outcomes[axis] !== outcomes[axis]) ? [index] : []));
      if (nearest === undefined || differ.length < nearest.differ.length) nearest = { state, differ };
    }
    if (nearest === undefined) continue;
    const first = outcomes.findIndex((outcome_, axis) => nearest.state.outcomes[axis] !== outcome_);
    missing.push({
      outcomes,
      like: nearest.state.cases[0]!,
      but: nearest.differ.map((index) => ({ name: names[index]!, class: choice[index]!.class })),
      far: nearest.differ.length,
      first,
    });
  }
  missing.sort((a, b) => a.far - b.far || a.first - b.first);
  return { axes, reached: states, missing: missing.map(({ far: _far, first: _first, ...state }) => state) };
}

/** Where a guard sends a value, or `null` where the note does not show it. */
function read(guard: ParameterGuard, candidate: Parameters<typeof outcome>[1]): string | null {
  const went = outcome(guard, candidate);
  return went === 'unknown' ? null : went;
}

/** Every choice of one way per parameter, the first parameter's ways varying slowest. */
function product(ways: readonly (readonly Way[])[]): readonly (readonly Way[])[] {
  return ways.reduce<readonly (readonly Way[])[]>((choices, own) => choices.flatMap((choice) => own.map((way) => [...choice, way])), [[]]);
}
