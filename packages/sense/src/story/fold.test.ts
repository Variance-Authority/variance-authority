import { describe, expect, it } from 'vitest';
import { foldCounted, foldSteps, PERIOD, type Step } from './fold.js';

/** A route in one line: `a (b c)` is `a`, then `b c` again and again. */
function drawn(steps: readonly Step<string>[]): string {
  return steps.map((step) => ('token' in step ? step.token : `(${drawn(step.repeat)})`)).join(' ');
}

const fold = (route: string): string => drawn(foldSteps(route.split(' '), (token) => token));

describe('a folded route', () => {
  it('draws a loop once', () => {
    expect(fold('a b c b c b c d')).toBe('a (b c) d');
  });

  it('draws a loop inside a loop once, whatever count the inner one went round', () => {
    expect(fold('a b c c c b c b c c d')).toBe('a (b (c)) d');
  });

  it('keeps passes apart when they went through different places', () => {
    expect(fold('a b c a b d')).toBe('a b c a b d');
  });

  it('draws a single pass as itself', () => {
    expect(fold('a b c')).toBe('a b c');
  });

  it('folds the inner loop first, so the outer one folds around it', () => {
    expect(fold('a a b a a a b')).toBe('((a) b)');
  });

  it(`leaves a body longer than ${PERIOD} steps unfolded`, () => {
    const body = Array.from({ length: PERIOD + 1 }, (_, at) => `s${at}`).join(' ');
    expect(fold(`${body} ${body}`)).toBe(`${body} ${body}`);
  });

  it('folds tokens by the key the caller gives, and the first stands for the rest', () => {
    const steps = foldSteps([{ at: 'a', line: 1 }, { at: 'a', line: 2 }], (token) => token.at);
    expect(steps).toEqual([{ repeat: [{ token: { at: 'a', line: 1 } }], times: 2 }]);
  });

  it('counts how many times each loop went round in all, and adds the passes of each step together', () => {
    const tokens = 'a a b a a a b'.split(' ').map((at) => ({ at, times: 1 }));
    const steps = foldSteps(tokens, (token) => token.at, (kept, folded) => ({ at: kept.at, times: kept.times + folded.times }));
    expect(steps).toEqual([
      { repeat: [{ repeat: [{ token: { at: 'a', times: 5 } }], times: 5 }, { token: { at: 'b', times: 2 } }], times: 2 },
    ]);
  });
});

/**
 * The rule as the module states it, pass by pass: every repeat one step long
 * across the whole route, then two, and so on, starting again from one
 * whenever anything folded.
 */
function foldedPassByPass(route: readonly Counted[]): Step<Counted>[] {
  let steps: Step<Counted>[] = route.map((token) => ({ token }));
  const shapeOf = (step: Step<Counted>): string =>
    'token' in step ? step.token.at : step.repeat.length === 1 ? shapeOf(step.repeat[0]!) : `(${step.repeat.map(shapeOf).join(' ')})`;
  for (let period = 1; period <= PERIOD; period += 1) {
    const shapes = steps.map(shapeOf);
    const out: Step<Counted>[] = [];
    let at = 0;
    while (at < steps.length) {
      const pass = (times: number): string => shapes.slice(at + times * period, at + (times + 1) * period).join('|');
      let times = 1;
      while (at + (times + 1) * period <= steps.length && pass(times) === pass(0)) times += 1;
      if (times < 2) {
        out.push(steps[at]!);
        at += 1;
        continue;
      }
      let body = steps.slice(at, at + period);
      for (let pass = 1; pass < times; pass += 1) body = body.map((step, offset) => passedAgain(step, steps[at + pass * period + offset]!));
      out.push(body.length === 1 && 'repeat' in body[0]! ? body[0]! : { repeat: body, times });
      at += times * period;
    }
    if (out.length === steps.length) continue;
    steps = out;
    period = 0;
  }
  return steps;
}

/** A token that counts the passes it stands for. */
interface Counted {
  readonly at: string;
  readonly times: number;
}

const counted = (route: readonly string[]): Counted[] => route.map((at) => ({ at, times: 1 }));
const addedUp = (kept: Counted, folded: Counted): Counted => ({ at: kept.at, times: kept.times + folded.times });

/** A step that ran again: a loop of one step meeting that step is one more time round. */
function passedAgain(kept: Step<Counted>, folded: Step<Counted>): Step<Counted> {
  if ('token' in kept && 'token' in folded) return { token: addedUp(kept.token, folded.token) };
  if ('repeat' in kept && 'repeat' in folded && kept.repeat.length === folded.repeat.length) {
    return { repeat: kept.repeat.map((step, at) => passedAgain(step, folded.repeat[at]!)), times: kept.times + folded.times };
  }
  if ('repeat' in kept && 'token' in folded) return { repeat: [passedAgain(kept.repeat[0]!, folded)], times: kept.times + 1 };
  if ('token' in kept && 'repeat' in folded) return { repeat: [passedAgain(kept, folded.repeat[0]!)], times: folded.times + 1 };
  if ('repeat' in kept && 'repeat' in folded) return { repeat: [passedAgain(kept.repeat[0]!, folded)], times: kept.times + 1 };
  return kept;
}

/** A route of a few tokens, drawn at random from `seed`, with runs that repeat. */
function routeOf(seed: number, length: number): string[] {
  let state = seed;
  const next = (bound: number): number => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % bound;
  };
  const route: string[] = [];
  while (route.length < length) {
    const body = Array.from({ length: 1 + next(4) }, () => 'abcde'[next(5)]!);
    const times = 1 + next(4);
    for (let pass = 0; pass < times; pass += 1) route.push(...body);
  }
  return route;
}

/**
 * A loop of a few steps that went round again and again, then a step apart,
 * the whole again: the inner loop folds at its length, and the outer one at a
 * shorter length after it, over the step the inner fold left.
 */
function loopsApart(seed: number): string[] {
  let state = seed;
  const next = (bound: number): number => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state % bound;
  };
  const route: string[] = [];
  for (let block = 0; block < 1 + next(4); block += 1) {
    const inner = Array.from({ length: 3 + next(5) }, () => 'abcdef'[next(6)]!);
    const outer = 2 + next(3);
    for (let pass = 0; pass < outer; pass += 1) {
      for (let round = 0; round < 2 + next(3); round += 1) route.push(...inner);
      route.push('x');
    }
    route.push(...Array.from({ length: next(3) }, () => 'abcdefx'[next(7)]!));
  }
  return route;
}

/**
 * Thirty-two loops side by side, each of a body one step longer than the last,
 * and inside each pass a run that went round once, twice or three times: the
 * runs fold first, then each loop on a pass of its own, as a Testing Library
 * query nests one walk inside another.
 */
function nestedLoops(rows: number): string[] {
  const route: string[] = [];
  for (let body = 2; body <= 33; body += 1) {
    for (let row = 0; row < rows; row += 1) {
      for (let at = 1; at < body; at += 1) route.push(`s${body}.${at}`);
      for (let pass = 0; pass <= row % 3; pass += 1) route.push(`t${body}`);
    }
  }
  return route;
}

describe('the work of a fold', () => {
  it('draws every route as the rule does, pass by pass', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const route = routeOf(seed, 40 + (seed % 120));
      const tokens = counted(route);
      expect(foldSteps(tokens, (token) => token.at, addedUp), route.join(' ')).toEqual(foldedPassByPass(tokens));
    }
    // Loops of three fold at both ends and in the middle, and then a loop of two
    // folds only in the middle: the steps left at either end move past it.
    const apart = [...'abcabcqdefdefydefdefyghighi'];
    expect(foldSteps(counted(apart), (token) => token.at, addedUp)).toEqual(foldedPassByPass(counted(apart)));
    for (let seed = 1; seed <= 300; seed += 1) {
      const route = loopsApart(seed);
      const tokens = counted(route);
      expect(foldSteps(tokens, (token) => token.at, addedUp), route.join(' ')).toEqual(foldedPassByPass(tokens));
    }
    const nested = counted(nestedLoops(12));
    expect(foldSteps(nested, (token) => token.at, addedUp)).toEqual(foldedPassByPass(nested));
  });

  it('compares the shape of each step a bounded number of times however many loops fold in turn', () => {
    // Every fold started a sweep of every period over the whole route again,
    // so a route whose loops fold in thirty-two turns was swept thirty-two
    // times: about 277 comparisons a token. A fold changes only the step it
    // leaves, so only the windows around that step are read again.
    const route = nestedLoops(500);
    const { compared } = foldCounted(route, (token) => token);
    expect(compared / route.length).toBeLessThan(PERIOD + 8);
  });
});
