import { describe, expect, it } from 'vitest';
import { parseSync } from 'oxc-parser';
import { sourceCut } from '../test-selection/coverage-rows.js';
import type { Block } from '../instrument/index.js';
import { CASE_SCOPE } from '../test-selection/cases.js';
import { breakText, enteredThrows, switchedText, type RegionOperator } from './break-text.js';
import { EXTREME } from './extreme-policy.js';

/** One file whose regions hold a function of each body, a branch with an else, and a handler. */
const SOURCE = [
  'export function total(items) {',
  '  let sum = 0;',
  '  for (const item of items) sum += item;',
  '  return sum;',
  '}',
  'export const double = (n) =>',
  '  n * 2;',
  'export const add = (a) => (b) => a + b;',
  'export function pick(flag) {',
  '  if (flag) {',
  '    return 1;',
  '  } else {',
  '    return 2;',
  '  }',
  '}',
  'export function guard(run) {',
  '  try {',
  '    return run();',
  '  } catch (error) {',
  '    return error.message;',
  '  }',
  '}',
  '',
].join('\n');

/** Why a span that declares a name the code around it reads is left unswitched. */
const REASON = 'it declares a name the code around it may read, so it cannot be skipped behind a switch';

/** How each function of the file ends on inputs that enter every region, each a value or the message it threw. */
function outcomes(text: string, on: (id: number) => boolean): unknown[] {
  const made = new Function('on', `${text.replaceAll('export ', '')}\nreturn { total, double, add, pick, guard };`) as (on: (id: number) => boolean) => Record<string, (...args: unknown[]) => unknown>;
  const { total, double, add, pick, guard } = made(on);
  const calls = [() => total!([1, 2, 3]), () => double!(4), () => (add!(1) as (b: number) => unknown)(2), () => pick!(true), () => pick!(false), () => guard!(() => 5), () => guard!(() => { throw new Error('read'); })];
  return calls.map((call) => {
    try {
      return { value: call() };
    } catch (error) {
      return { thrown: (error as Error).message };
    }
  });
}

/** Every break the file's cut allows, numbered in order. */
const breaks = (sourceCut(SOURCE, 'switched.js', 'presence')?.blocks ?? [])
  .flatMap((block) => ((EXTREME.breaks as Record<string, readonly RegionOperator[]>)[block.kind] ?? []).map((operator) => ({ span: block, operator })))
  .filter(({ span, operator }) => !('reason' in breakText('switched.js', SOURCE, span, operator)));
const switched = switchedText('switched.js', SOURCE, breaks.map((each, id) => ({ ...each, on: `on(${id})` })));

describe('switchedText', () => {
  it('makes every break of the file behind its switch, each kind of region among them', () => {
    expect(new Set(breaks.map(({ span }) => span.kind))).toEqual(new Set(['function', 'continuation', 'branch', 'handler']));
    expect(switched.made).toEqual(breaks.map(() => true));
  });

  it('inserts no line, so every line stands where the recording placed it, and the code runs as written with every switch off', () => {
    expect(switched.text.split('\n')).toHaveLength(SOURCE.split('\n').length);
    expect(outcomes(switched.text, () => false)).toEqual(outcomes(SOURCE, () => false));
  });

  it.each(breaks.map(({ span, operator }, id) => [`${span.kind} at ${span.start}, ${operator}`, id] as const))(
    'does with one switch on what the file broken that way alone does: %s',
    (_title, id) => {
      const broken = breakText('switched.js', SOURCE, breaks[id]!.span, breaks[id]!.operator);
      if ('reason' in broken) throw new Error(broken.reason);

      expect(outcomes(switched.text, (each) => each === id)).toEqual(outcomes(broken.text, () => false));
    },
  );

  it('leaves a span that declares a function a closure before it calls unswitched, and says why, the rest switched', () => {
    const source = ['export function total(items) {', '  const run = () => twice();', '  let sum = 0;', '  for (const item of items) sum += item;', '  return run();', '  function twice() { return sum * 2; }', '}', ''].join('\n');
    const blocks = sourceCut(source, 'twice.js', 'presence')?.blocks ?? [];
    const continuation = blocks.find(({ kind }) => kind === 'continuation')!;
    const fn = blocks.find(({ kind }) => kind === 'function')!;
    const answer = switchedText('twice.js', source, [{ span: continuation, operator: 'skipped', on: 'on(0)' }, { span: fn, operator: 'returnsNothing', on: 'on(1)' }]);

    expect(answer.made).toEqual([REASON, true]);
  });

  it('breaks the inner function of a curried arrow, not the outer one that returns it', () => {
    const inner = breaks.find(({ span, operator }) => span.kind === 'function' && SOURCE.slice(span.start).startsWith('(b)') && operator === 'returnsNothing')!;
    const broken = breakText('switched.js', SOURCE, inner.span, inner.operator);

    expect('text' in broken && broken.text.split('\n')[7]).toBe('export const add = (a) => (b) => (undefined);');
  });

  it('leaves a continuation unswitched when a closure before it reads a name it declares, and a branch when it declares a `var` the code after it reads', () => {
    const late = ['export function late(skip) {', '  const read = () => state;', '  if (skip) return null;', '  const state = 2;', '  return read();', '}', ''].join('\n');
    const seed = ['export function seed(flag) {', '  if (flag) {', '    var state = 1;', '  }', '  return state;', '}', ''].join('\n');
    const made = (source: string, kind: string, operator: RegionOperator): readonly (string | true)[] => {
      const span = (sourceCut(source, 'declares.js', 'presence')?.blocks ?? []).find((block) => block.kind === kind && !('reason' in breakText('declares.js', source, block, operator)))!;
      return switchedText('declares.js', source, [{ span, operator, on: 'on(0)' }]).made;
    };

    expect([made(late, 'continuation', 'skipped'), made(seed, 'branch', 'skipped')]).toEqual([[REASON], [REASON]]);
  });

  it('reads a name a span declares in the function nearest around it, so an outer function reading a name of its own spelt alike leaves the span switched', () => {
    const source = ['export function outer(flag) {', '  const state = 0;', '  function inner() {', '    if (flag) {', '      const state = 1;', '      void state;', '    }', '    return 2;', '  }', '  return inner() + state;', '}', ''].join('\n');
    const span = (sourceCut(source, 'nested.js', 'presence')?.blocks ?? []).find((block) => block.kind === 'branch' && !('reason' in breakText('nested.js', source, block, 'skipped')))!;

    expect(switchedText('nested.js', source, [{ span, operator: 'skipped', on: 'on(0)' }]).made).toEqual([true]);
  });

  it('switches a function whose directive has no semicolon to return nothing, on the directive line', () => {
    const source = ['export function size(n) {', "  'use strict'", '  return n;', '}', ''].join('\n');
    const span = (sourceCut(source, 'size.js', 'presence')?.blocks ?? []).find(({ kind }) => kind === 'function')!;
    const answer = switchedText('size.js', source, [{ span, operator: 'returnsNothing', on: 'on(0)' }]);

    expect(answer.made).toEqual([true]);
    expect(answer.text.split('\n')).toEqual(['export function size(n) {', "  'use strict'; if (on(0)) return;", ...source.split('\n').slice(2)]);
  });
});

describe('enteredThrows', () => {
  // What a function's throw asks first: whether the seam holds it, as it does while the file is still loading.
  const SCOPE = `globalThis[Symbol.for(${JSON.stringify(Symbol.keyFor(CASE_SCOPE))})]`;
  // A break is planned only in a region of a kind the policy breaks.
  const planned = (source: string, path: string): Block[] => (sourceCut(source, path, 'presence')?.blocks ?? []).filter(({ kind }) => kind in EXTREME.breaks);
  const blocksOf = (source: string, path: string): Map<number, Block> => new Map((sourceCut(source, path, 'presence')?.blocks ?? []).map((block) => [block.ordinal, block]));
  const spans = planned(SOURCE, 'switched.js');
  const blocks = blocksOf(SOURCE, 'switched.js');
  const thrown = (text: string): unknown[] => outcomes(text, () => false).map((each) => ((each as { thrown?: string }).thrown === 'canary' ? 'canary' : each));

  it('loads as written and inserts no line, with the function around every kind of region made to throw', () => {
    const made = enteredThrows('switched.js', SOURCE, blocks, spans, 'canary');

    expect([new Set(spans.map(({ kind }) => kind)), made.split('\n').length]).toEqual([new Set(['function', 'continuation', 'branch', 'handler']), SOURCE.split('\n').length]);
    expect(thrown(made)).toEqual(outcomes(SOURCE, () => false).map(() => 'canary'));
  });

  it.each(spans.filter(({ kind }) => kind !== 'function').map((span) => [`${span.kind} at ${span.start}`, span] as const))(
    'throws once the code enters the function around the region, and runs as written where it does not: %s',
    (_title, span) => {
      const made = enteredThrows('switched.js', SOURCE, blocks, [span], 'canary');
      const before = outcomes(SOURCE, () => false);
      const after = thrown(made);

      expect(after).toContain('canary');
      expect(after.filter((each) => each !== 'canary')).toEqual(before.filter((_each, at) => after[at] !== 'canary'));
    },
  );

  it('throws once in a function whose regions include an `if` with no `else` and a directive with no semicolon', () => {
    const source = ['export function size(n) {', "  'use strict'", '  if (n < 0) n = -n;', '  return n;', '}', ''].join('\n');
    const all = planned(source, 'size.js');
    const made = enteredThrows('size.js', source, blocksOf(source, 'size.js'), all, 'canary');

    expect(all.some(({ kind, start, end }) => kind === 'branch' && start === end)).toBe(true);
    expect(made.split('\n')).toEqual(['export function size(n) {', `  'use strict'; if (!__varianceAuthorityHeld()) throw new Error("canary");`, ...source.split('\n').slice(2, -1), `function __varianceAuthorityHeld() { try { return (__varianceAuthorityHeld.ask ??= (() => {}).constructor("thrown", ${JSON.stringify(`return ${SCOPE}?.hold?.(thrown);`)}))(new Error("canary")); } catch { return undefined; } }`]);
  });

  it('hands its throw to the seam while the file loads, throws once the seam no longer holds it, and throws as entered where no seam says', () => {
    const source = ['export function size(n) {', '  return n < 0 ? -n : n;', '}', ''].join('\n');
    const made = enteredThrows('size.js', source, blocksOf(source, 'size.js'), planned(source, 'size.js'), 'canary');
    const called = (scope: unknown): unknown => {
      const holder = globalThis as Record<symbol, unknown>;
      const before = holder[CASE_SCOPE];
      holder[CASE_SCOPE] = scope;
      try {
        return new Function(`${made.replace('export ', '')}\nreturn size(-2);`)();
      } catch (error) {
        return (error as Error).message;
      } finally {
        holder[CASE_SCOPE] = before;
      }
    };

    const handed: unknown[] = [];
    // A module that calls the function as it loads still loads: the seam holds the throw, and is handed it to raise later.
    expect([called({ hold: (thrown: unknown) => handed.push(thrown) > 0 }), called({ hold: () => false }), called(undefined)]).toEqual([2, 'canary', 'canary']);
    expect(handed).toEqual([new Error('canary')]);
  });

  it('names its own function apart from one the source already spells so', () => {
    const source = ['export function size(n) {', '  return n;', '}', 'export const __varianceAuthorityHeld = 1;', ''].join('\n');
    const made = enteredThrows('size.js', source, blocksOf(source, 'size.js'), planned(source, 'size.js').filter(({ kind }) => kind === 'function'), 'canary');

    expect([parseSync('size.js', made).errors, made.includes('function __varianceAuthorityHeld1()'), made.includes('if (!__varianceAuthorityHeld1()) throw')]).toEqual([[], true, true]);
  });

  it('asks the seam through a function of its own, so a function that binds `globalThis` or `Symbol` itself still loads, and still throws once loaded', () => {
    const source = ['export function size(n, Symbol) {', '  const globalThis = 1;', '  return n < 0 ? -n : n + globalThis;', '}', ''].join('\n');
    const made = enteredThrows('size.js', source, blocksOf(source, 'size.js'), planned(source, 'size.js'), 'canary');
    const called = (scope: unknown): unknown => {
      const holder = globalThis as Record<symbol, unknown>;
      const before = holder[CASE_SCOPE];
      holder[CASE_SCOPE] = scope;
      try {
        return new Function(`${made.replace('export ', '')}\nreturn size(2, 'mine');`)();
      } catch (error) {
        return (error as Error).message;
      } finally {
        holder[CASE_SCOPE] = before;
      }
    };

    expect([made.split('\n').length, called({ hold: () => true }), called({ hold: () => false })]).toEqual([source.split('\n').length, 3, 'canary']);
  });

  it('asks the seam past the module\'s own bindings too, so a module that declares `globalThis` and `Symbol` still loads, and still throws once loaded', () => {
    const source = ['const globalThis = {};', 'const Symbol = 2;', 'export function size(n) {', '  return n < 0 ? -n : n + Symbol;', '}', ''].join('\n');
    const made = enteredThrows('size.js', source, blocksOf(source, 'size.js'), planned(source, 'size.js'), 'canary');
    const called = (scope: unknown): unknown => {
      const holder = globalThis as Record<symbol, unknown>;
      const before = holder[CASE_SCOPE];
      holder[CASE_SCOPE] = scope;
      try {
        return new Function(`${made.replace('export ', '')}\nreturn size(2);`)();
      } catch (error) {
        return (error as Error).message;
      } finally {
        holder[CASE_SCOPE] = before;
      }
    };

    expect([made.split('\n').length, called({ hold: () => true }), called({ hold: () => false })]).toEqual([source.split('\n').length, 4, 'canary']);
  });

  it('throws as entered where the page refuses to compile code, as where no seam says', () => {
    const source = ['export function size(n) {', '  return n < 0 ? -n : n;', '}', ''].join('\n');
    const made = enteredThrows('size.js', source, blocksOf(source, 'size.js'), planned(source, 'size.js'), 'canary');
    const holder = globalThis as Record<symbol, unknown>;
    const before = holder[CASE_SCOPE];
    const run = new Function(`${made.replace('export ', '')}\nreturn size(2);`);
    const compile = Object.getOwnPropertyDescriptor(Function.prototype, 'constructor')!;
    holder[CASE_SCOPE] = { hold: () => true };
    Object.defineProperty(Function.prototype, 'constructor', { ...compile, value: () => { throw new EvalError('refused by the page'); } });
    try {
      expect(() => run()).toThrow('canary');
    } finally {
      Object.defineProperty(Function.prototype, 'constructor', compile);
      holder[CASE_SCOPE] = before;
    }
  });

  it('throws first thing in the module, after its directives, for a region no function holds, which a case enters by loading the module in its run', () => {
    const source = ["'use strict'", 'export let mode = 0;', 'if (globalThis.wide) mode = 1;', ''].join('\n');
    const top = planned(source, 'mode.js').filter(({ kind }) => kind === 'branch');
    const made = enteredThrows('mode.js', source, blocksOf(source, 'mode.js'), top, 'canary');

    expect([top.length, made.split('\n')]).toEqual([2, [`'use strict'; throw new Error("canary");`, ...source.split('\n').slice(1)]]);
  });

  it('throws first thing in the module after its hashbang line, where no function holds a region, and the text still parses', () => {
    const source = ['#!/usr/bin/env node', 'export let mode = 0;', 'if (globalThis.wide) mode = 1;', ''].join('\n');
    const top = planned(source, 'mode.js').filter(({ kind }) => kind === 'branch');
    const made = enteredThrows('mode.js', source, blocksOf(source, 'mode.js'), top, 'canary');

    expect([parseSync('mode.js', made).errors, made.split('\n')]).toEqual([[], ['#!/usr/bin/env node', 'throw new Error("canary"); export let mode = 0;', ...source.split('\n').slice(2)]]);
  });
});
