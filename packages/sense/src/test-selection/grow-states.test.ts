import { describe, expect, it } from 'vitest';
import { statesOf } from './grow-states.js';
import type { ParameterGuard } from './grow-values.js';

const LOADING: ParameterGuard = { name: 'loading', subject: 'value', test: 'truthy', line: 2 };
const ERROR: ParameterGuard = { name: 'error', subject: 'value', test: 'nullish', line: 3 };
const ABOVE_ZERO: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '>', literal: '0', line: 2 };
const NOT_S: ParameterGuard = { name: 's', subject: 'value', test: 'truthy', line: 3 };

describe('the states a function\'s calls reached, and those its guards allow that none did', () => {
  it('names each call\'s state by where every guard sent it, and a state no call reached with the case it is one value from', () => {
    const states = statesOf(['loading', 'error'], [LOADING, ERROR], [
      { case: 'shows the spinner', notes: ['handed loading=true, error=undefined'] },
      { case: 'shows the list', notes: ['handed loading=false, error=undefined'] },
      { case: 'shows the failure', notes: ["handed loading=false, error=ref1 Error"] },
    ]);
    expect(states).toEqual({
      axes: [{ line: 2, guard: 'loading as a condition' }, { line: 3, guard: 'error ?? …' }],
      reached: [
        { outcomes: ['truthy', 'nullish'], cases: ['shows the spinner'] },
        { outcomes: ['falsy', 'nullish'], cases: ['shows the list'] },
        { outcomes: ['falsy', 'held'], cases: ['shows the failure'] },
      ],
      // Loading and failed at once: the one state the guards allow that no case reached.
      missing: [{ outcomes: ['truthy', 'held'], like: 'shows the spinner', but: [{ name: 'error', value: 'Error' }] }],
      unreached: 1,
      // No call says which component instance it is of.
      moves: { unread: 3 },
    });
  });

  it('fills a gap with a class no case handed where no handed value reaches it', () => {
    const states = statesOf([], [ABOVE_ZERO, NOT_S], [
      { case: 'a', notes: ["handed n=5, s='a'"] },
      { case: 'b', notes: ["handed n=7, s='bc'"] },
    ]);
    expect(states.reached).toEqual([{ outcomes: ['true', 'truthy'], cases: ['a', 'b'] }]);
    expect(states.missing).toEqual([
      { outcomes: ['false', 'truthy'], like: 'a', but: [{ name: 'n', value: '0' }] },
      { outcomes: ['true', 'falsy'], like: 'a', but: [{ name: 's', value: "''" }] },
      { outcomes: ['false', 'falsy'], like: 'a', but: [{ name: 'n', value: '0' }, { name: 's', value: "''" }] },
    ]);
  });

  it('reads each call of a case apart, so one case that reaches two states reaches both', () => {
    const states = statesOf([], [NOT_S], [{ case: 'a', notes: ["handed s='a'", "handed s=''"] }]);
    expect(states.reached).toEqual([{ outcomes: ['truthy'], cases: ['a'] }, { outcomes: ['falsy'], cases: ['a'] }]);
    expect(states.missing).toEqual([]);
  });

  it('leaves a guard whose parameter a call\'s note does not show unread for that call, and asks nothing of it', () => {
    const states = statesOf([], [ABOVE_ZERO, NOT_S], [{ case: 'a', notes: ['handed n=5'] }]);
    expect(states.reached).toEqual([{ outcomes: ['true', null], cases: ['a'] }]);
    expect(states.missing).toEqual([{ outcomes: ['false', null], like: 'a', but: [{ name: 'n', value: '0' }] }]);
  });

  it('reads no state for a call whose note shows none of its values', () => {
    const states = statesOf([], [NOT_S], [{ case: 'a', notes: ["handed s='a value the tap cut…"] }]);
    expect(states).toMatchObject({ reached: [], missing: [], unreached: 0 });
  });

  it('names a gap near a call whose note does not show a parameter by a value of that parameter', () => {
    const states = statesOf([], [ABOVE_ZERO, NOT_S], [
      { case: 'a', notes: ["handed n=5, s='x'"] },
      { case: 'b', notes: ["handed n=-1, s='a value the tap cut…"] },
    ]);
    expect(states.reached).toEqual([{ outcomes: ['true', 'truthy'], cases: ['a'] }, { outcomes: ['false', null], cases: ['b'] }]);
    expect(states.missing).toEqual([
      { outcomes: ['false', 'truthy'], like: 'a', but: [{ name: 'n', value: 'neg' }] },
      { outcomes: ['true', 'falsy'], like: 'a', but: [{ name: 's', value: "''" }] },
      { outcomes: ['false', 'falsy'], like: 'b', but: [{ name: 's', value: "''" }] },
    ]);
    expect(states.unreached).toBe(3);
  });

  it('offers no way of a parameter by a value its note shows too little of for the guard to read', () => {
    const IS_LONG: ParameterGuard = { name: 's', subject: 'value', test: 'compare', operator: '===', literal: `"ab${'c'.repeat(50)}"`, line: 3 };
    const states = statesOf([], [ABOVE_ZERO, IS_LONG], [
      { case: 'a', notes: [`handed n=5, s='ab${'c'.repeat(37)}…'`] },
      { case: 'b', notes: ["handed n=-1, s='abc'"] },
    ]);
    expect(states.reached).toEqual([{ outcomes: ['true', null], cases: ['a'] }, { outcomes: ['false', 'false'], cases: ['b'] }]);
    // Two ways of each parameter, so four states: the clipped value is no third way, and no gap is one of it.
    expect(states.unreached).toBe(3);
    expect(states.missing.flatMap((state) => state.outcomes)).not.toContain(null);
  });

  it('has no states for a function no guard reads a parameter of', () => {
    expect(statesOf([], [], [{ case: 'a', notes: ['handed n=5'] }])).toEqual({ axes: [], reached: [], missing: [], unreached: 0 });
  });

  it('names a way a handed value took by that value where its class goes both ways, not by a class the case already holds', () => {
    // Both lengths the guard could be put were handed, so neither is offered, and `Array(n)` goes both ways.
    const LONG: ParameterGuard = { name: 'xs', subject: 'length', test: 'compare', operator: '>', literal: '2', line: 2 };
    const states = statesOf([], [LONG, NOT_S], [
      { case: 'A', notes: ["handed xs=ref1 Array(2), s='a'"] },
      { case: 'B', notes: ["handed xs=ref1 Array(3), s=''"] },
    ]);
    expect(states.missing.find((state) => state.outcomes.join() === 'true,truthy')).toEqual({ outcomes: ['true', 'truthy'], like: 'A', but: [{ name: 'xs', value: 'ref1 Array(3)' }] });
  });

  it('names the state past a length limit no call crossed by a length past it', () => {
    const LIMIT: ParameterGuard = { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '100', line: 2 };
    const states = statesOf(['s'], [LIMIT], [{ case: 'a', notes: ["handed s='abc'"] }]);
    expect(states.missing).toContainEqual({ outcomes: ['true'], like: 'a', but: [{ name: 's', value: 'length 101' }] });
  });

  it.each([
    // Most strings of a length equal no one literal, so the literal names the state that equals it.
    ['===', '1', '===', '"a"', "'abc'", 'true,true', ["'a'"]],
    ['===', '1', '===', '"a"', "'abc'", 'true,false', ['length 1']],
    ['===', '3', '!==', '"aaa"', "'a'", 'true,false', ["'aaa'"]],
    ['>', '3', '===', '"json"', "'x'", 'true,false', ['length 4']],
    // A string's order is in its letters, which a length does not say.
    ['>', '5', '>', '"b"', "'c'", 'true,false', []],
  ])('where length %s %s and the value %s %s are asked and %s was handed, names the state %s by %j', (sized, length, operator, literal, shown, outcomes, values) => {
    const guards = [
      { name: 's', subject: 'length', test: 'compare', operator: sized, literal: length, line: 2 },
      { name: 's', subject: 'value', test: 'compare', operator, literal, line: 3 },
    ] as ParameterGuard[];
    const states = statesOf(['s'], guards, [{ case: 'a', notes: [`handed s=${shown}`] }]);
    expect(states.missing.filter((state) => state.outcomes.join() === outcomes).flatMap((state) => state.but.map((one) => one.value))).toEqual(values);
  });

  it('names the array a length guard asks for where the cases handed a string and an array', () => {
    const guards: ParameterGuard[] = [
      { name: 's', subject: 'typeof', test: 'compare', operator: '===', literal: '"string"', line: 2 },
      { name: 's', subject: 'length', test: 'compare', operator: '===', literal: '2', line: 3 },
    ];
    const states = statesOf(['s'], guards, [{ case: 'a', notes: ["handed s='a'"] }, { case: 'b', notes: ['handed s=ref1 Array(1)'] }]);
    const named = (outcomes: string): string[] => states.missing.filter((state) => state.outcomes.join() === outcomes).flatMap((state) => state.but.map((one) => one.value));
    expect([named('true,true'), named('false,true')]).toEqual([['length 2'], ['Array(n)']]);
  });

  it('names no state by a length where a story cut a handed string short', () => {
    const LIMIT: ParameterGuard = { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '100', line: 2 };
    const states = statesOf(['s'], [LIMIT], [{ case: 'a', notes: ["handed s='abc'"] }, { case: 'b', notes: [`handed s='${'a'.repeat(39)}…'`] }]);
    expect(states.missing.flatMap((state) => state.but).filter((one) => one.value.startsWith('length'))).toEqual([]);
  });

  it('stops at its limit nearest first, and counts every state none reached without listing them', () => {
    const props = Array.from({ length: 24 }, (_, index): ParameterGuard => ({ name: `p${index}`, subject: 'value', test: 'truthy', line: index + 1 }));
    const note = `handed ${props.map((prop) => `${prop.name}=1`).join(', ')}`;
    const started = performance.now();
    const states = statesOf([], props, [{ case: 'all set', notes: [note] }], 3);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(states.unreached).toBe(2 ** 24 - 1);
    expect(states.missing.map((state) => state.but)).toEqual([
      [{ name: 'p0', value: '0' }],
      [{ name: 'p1', value: '0' }],
      [{ name: 'p2', value: '0' }],
    ]);
  });
});

describe('the moves one component instance made between states', () => {
  const PARAMS = ['loading', 'error'];
  const at = (instance: string, loading: boolean, error = 'undefined') => `handed ${instance}loading=${loading}, error=${error}`;
  const [LOADS, SHOWS, FAILS] = [['truthy', 'nullish'], ['falsy', 'nullish'], ['falsy', 'held']];
  const movesOf = (...handed: Parameters<typeof statesOf>[2]) => statesOf(PARAMS, [LOADING, ERROR], handed).moves;

  it('are the changes between its successive renders, with the cases that made each, and every other pair of reached states is unmade', () => {
    expect(movesOf(
      { case: 'loads', notes: [at('#1.1 ', true), at('#1.2 ', true), at('#1.3 ', false)] },
      { case: 'loads again', notes: [at('#4.1 ', true), at('#4.2 ', false), at('#4.3 ', true)] },
      { case: 'fails', notes: [at('#2.1 ', false, 'ref1 Error')] },
    )).toEqual({
      made: [{ from: LOADS, to: SHOWS, cases: ['loads', 'loads again'] }, { from: SHOWS, to: LOADS, cases: ['loads again'] }],
      missing: [{ from: LOADS, to: FAILS }, { from: SHOWS, to: FAILS }, { from: FAILS, to: LOADS }, { from: FAILS, to: SHOWS }],
      unmade: 4,
      undecided: 0,
      unread: 0,
    });
  });

  it('follow the renders\' numbers, for a story folded by a loop gathers its passes out of order', () => {
    expect(movesOf({ case: 'a', notes: [at('#1.1 ', true), at('#1.3 ', false, 'ref1 Error'), at('#1.2 ', false), at('#1.4 ', true)] })).toMatchObject({ made: [[LOADS, SHOWS], [SHOWS, FAILS], [FAILS, LOADS]].map(([from, to]) => ({ from, to })) });
  });

  it('are none between two instances', () => {
    expect(movesOf({ case: 'two', notes: [at('#1.1 ', true), at('#2.1 ', false)] })).toMatchObject({ made: [], unmade: 2, undecided: 0 });
  });

  it('are not called unmade where a render the story dropped or cut short may have made them', () => {
    const fails = { case: 'fails', notes: [at('#9.1 ', false, 'ref1 Error')] };
    // The dropped render stood in any state, so it may have left loading for any, and come to the list from any.
    expect(movesOf({ case: 'lost', notes: [at('#1.1 ', true), at('#1.3 ', false)] }, fails)).toEqual({
      made: [], missing: [{ from: SHOWS, to: LOADS }, { from: SHOWS, to: FAILS }, { from: FAILS, to: LOADS }], unmade: 3, undecided: 3, unread: 0,
    });
    // Two dropped in a row may have moved between any two.
    expect(movesOf({ case: 'lost', notes: [at('#1.1 ', true), at('#1.4 ', false)] }, fails)).toMatchObject({ made: [], missing: [], unmade: 0, undecided: 6 });
    // The cut one had stopped loading, so it went to the list or to the failure.
    expect(movesOf({ case: 'cut', notes: [at('#1.1 ', true), 'handed #1.2 loading=false, error=ref1…'] }, { case: 'shows', notes: [at('#2.1 ', false)] }, fails))
      .toMatchObject({ made: [], missing: [{ from: SHOWS, to: LOADS }, { from: SHOWS, to: FAILS }, { from: FAILS, to: LOADS }, { from: FAILS, to: SHOWS }], undecided: 2 });
  });

  it('are not called unmade where the case may have made them in what its story dropped, or before the first render it holds', () => {
    const fails = { case: 'fails', notes: [at('#9.1 ', false, 'ref1 Error')] };
    expect(movesOf({ case: 'full', notes: [at('#1.1 ', true)], partial: true }, fails)).toMatchObject({ made: [], missing: [], unmade: 0, undecided: 2 });
    expect(movesOf({ case: 'loads', notes: [at('#1.1 ', true)] }, fails, { case: 'told nothing', notes: [], partial: true })).toMatchObject({ missing: [], undecided: 2 });
    // The last render's note was cut inside its first value, so it shows none.
    expect(movesOf({ case: 'cut', notes: [at('#1.1 ', true), 'handed #1.2 loading=ref1 Lo…'] }, fails)).toMatchObject({ missing: [{ from: FAILS, to: LOADS }], undecided: 1 });
    // Mounted loading in one case and updated in the next.
    expect(movesOf({ case: 'mounts', notes: [at('#1.1 ', true)] }, { case: 'updates', notes: [at('#1.2 ', false)] })).toMatchObject({ made: [], missing: [{ from: SHOWS, to: LOADS }], undecided: 1 });
  });

  it('are not called unmade where one case reached both states in calls of no known instance', () => {
    expect(movesOf({ case: 'unknown', notes: [at('', true), at('', false)] }, { case: 'two', notes: [at('#1.1 ', true), at('#2.1 ', false)] }))
      .toMatchObject({ made: [], missing: [], undecided: 2, unread: 2 });
  });

  it('are not called unmade where a case reached one end in a call of no known instance and the other in a render, for that call may be the render\'s instance too', () => {
    expect(movesOf({ case: 'mixed', notes: [at('#1.1 ', true), at('', false)] }, { case: 'shows', notes: [at('#2.1 ', false)] }))
      .toEqual({ made: [], missing: [], unmade: 0, undecided: 2, unread: 1 });
  });

  it('are not called unmade where one render number told two states, for a render of its own state keeps the props it had', () => {
    expect(movesOf({ case: 'own state', notes: [at('#1.1 ', true), at('#1.1 ', false)] }, { case: 'shows', notes: [at('#2.1 ', false)] }))
      .toEqual({ made: [], missing: [], unmade: 0, undecided: 2, unread: 0 });
  });

  it('are none inside one render its component is called in again with the same props, and undecided where the calls disagree', () => {
    expect(movesOf({ case: 'twice', notes: [at('#1.1 ', true), at('#1.1 ', true), at('#1.2 ', false), at('#1.2 ', false)] })).toMatchObject({ made: [{ from: LOADS, to: SHOWS }], undecided: 0 });
    // One that calls itself is not told apart from a render of its own state, which keeps its props: neither is unmade.
    expect(movesOf({ case: 'itself', notes: [at('#1.1 ', false), at('#1.1 ', true), at('#1.1 ', false)] })).toEqual({ made: [], missing: [], unmade: 0, undecided: 2, unread: 0 });
  });

  it('are unread for calls of no known instance, counted beside those that are read, and where no two states are shown whole', () => {
    expect(movesOf({ case: 'a', notes: [at('', true), at('', false)] })).toEqual({ unread: 2 });
    expect(movesOf({ case: 'a', notes: [at('', true), at('#1.1 ', true), at('#1.2 ', false)] })).toMatchObject({ unmade: 0, undecided: 1, unread: 1 });
    // A state only such a call reached is none a component was in.
    expect(movesOf({ case: 'a', notes: [at('', false, 'ref1 Error'), at('#1.1 ', true), at('#1.2 ', false)] })).toMatchObject({ missing: [{ from: SHOWS, to: LOADS }], unmade: 1 });
    expect(movesOf({ case: 'a', notes: ['handed #1.1 loading=true, error=ref1…', 'handed #1.2 loading=false, error=ref1…'] })).toEqual({ unread: 2 });
  });

  it('are not asked of a function that reached one state', () => {
    expect(movesOf({ case: 'a', notes: [at('#1.1 ', true), at('#1.2 ', true)] })).toBeUndefined();
  });

  it('name no more unmade ones than the limit, and count the rest', () => {
    const { moves } = statesOf(PARAMS, [LOADING, ERROR], [{ case: 'a', notes: [at('#1.1 ', true), at('#2.1 ', false)] }], 1);
    expect(moves).toMatchObject({ missing: [{ from: LOADS, to: SHOWS }], unmade: 2 });
  });
});

describe('the moves one object made between states, across the plain calls it was handed to', () => {
  const PARAMS = ['store', 'action'];
  const STATUS: ParameterGuard = { name: 'store.status', subject: 'value', test: 'compare', operator: '===', literal: '"loading"', line: 2 };
  const apply = (store: string, status: string) => `handed store=${store} Object, action=ref90 Object, store.status='${status}'`;
  const [LOADS, FAILS] = [['true'], ['false']];
  const movesOf = (...handed: Parameters<typeof statesOf>[2]) => statesOf(PARAMS, [STATUS], handed).moves;

  it('are two calls in a row handed one object whose path a guard reads, and the way back no case took is listed', () => {
    expect(movesOf(
      { case: 'fails', notes: [apply('ref1', 'loading'), apply('ref1', 'failed')] },
      { case: 'loads', notes: [apply('ref2', 'loading')] },
    )).toEqual({ made: [{ from: LOADS, to: FAILS, cases: ['fails'] }], missing: [{ from: FAILS, to: LOADS }], unmade: 1, undecided: 0, unread: 0 });
  });

  it('are none between two objects', () => {
    expect(movesOf({ case: 'two', notes: [apply('ref1', 'loading'), apply('ref2', 'failed')] })).toMatchObject({ made: [], unmade: 2, unread: 0 });
  });

  it('are unread for an object no guard reads a path below', () => {
    const OWN: ParameterGuard = { name: 'action', subject: 'value', test: 'nullish', line: 2 };
    const call = (action: string) => `handed store=ref1 Object, action=${action}`;
    expect(statesOf(PARAMS, [OWN], [{ case: 'a', notes: [call('ref2 Object'), call('undefined')] }]).moves).toEqual({ unread: 2 });
  });

  it('are unread where a loop the story folded holds the function at two steps, whose passes stand gathered by step', () => {
    expect(movesOf({ case: 'folded', unordered: true, notes: [apply('ref1', 'loading'), apply('ref1', 'loading'), apply('ref1', 'failed'), apply('ref1', 'failed')] })).toEqual({ unread: 4 });
  });

  it('are keyed by the first parameter a guard reads below alone, so a call that holds no object there is unread', () => {
    const KEY: ParameterGuard = { name: 'action.type', subject: 'value', test: 'nullish', line: 3 };
    const call = (store: string, status: string) => `handed store=${store}, action=ref9 Object, store.status='${status}', action.type=undefined`;
    expect(statesOf(PARAMS, [STATUS, KEY], [{ case: 'a', notes: [call('undefined', 'loading'), call('undefined', 'failed')] }]).moves).toEqual({ unread: 2 });
  });

  it('are not made by an object whose own paths stayed where they were, as a config handed beside the state', () => {
    const STRICT: ParameterGuard = { name: 'config.strict', subject: 'value', test: 'truthy', line: 2 };
    const LOADING: ParameterGuard = { name: 'state.status', subject: 'value', test: 'compare', operator: '===', literal: '"loading"', line: 3 };
    const call = (state: string, status: string) => `handed config=ref1 Object, state=${state} Object, config.strict=true, state.status='${status}'`;
    expect(statesOf(['config', 'state'], [STRICT, LOADING], [{ case: 'two objects', notes: [call('ref2', 'loading'), call('ref3', 'failed')] }]).moves)
      .toMatchObject({ made: [], missing: [{ from: ['truthy', 'false'], to: ['truthy', 'true'] }], undecided: 1 });
  });

  it('are unread where the case ran in two pages, whose refs each number from one', () => {
    expect(movesOf({ case: 'pages', pages: true, notes: [apply('ref1', 'loading'), apply('ref1', 'failed')] })).toEqual({ unread: 2 });
  });
});

describe('the states of an object and the paths below it', () => {
  it('lists the state below a parameter whose guard sends null and a value the same way, with its path absent and null handed', () => {
    const HELD: ParameterGuard = { name: 'o', subject: 'value', test: 'truthy', line: 2 };
    const STATUS: ParameterGuard = { name: 'o.status', subject: 'value', test: 'compare', operator: '===', literal: '"a"', line: 3 };
    const found = statesOf(['o'], [HELD, STATUS], [
      { case: 'a', notes: ["handed o=ref1 Object, o.status='a'"] },
      { case: 'b', notes: ["handed o=ref2 Object, o.status='b'"] },
    ]);
    expect(found.missing.find((state) => state.outcomes[1] === null)?.but).toEqual([{ name: 'o', value: expect.stringMatching(/^(?:null|undefined)$/u) }]);
  });

  it('lists no state where one path below a parameter is absent and another holds a value', () => {
    const HELD: ParameterGuard = { name: 'o', subject: 'value', test: 'truthy', line: 2 };
    const STATUS: ParameterGuard = { name: 'o.status', subject: 'value', test: 'compare', operator: '===', literal: '"a"', line: 3 };
    const KIND: ParameterGuard = { name: 'o.kind', subject: 'value', test: 'compare', operator: '===', literal: '"k"', line: 4 };
    const found = statesOf(['o'], [HELD, STATUS, KIND], [
      { case: 'a', notes: ["handed o=ref1 Object, o.status='a', o.kind='k'"] },
      { case: 'zero', notes: ['handed o=0'] },
    ]);
    expect(found.missing.filter((state) => (state.outcomes[1] === null) !== (state.outcomes[2] === null))).toEqual([]);
  });

  it('hands the parameter alone, and no value at a path, for a state below a parameter that holds nothing', () => {
    const HELD: ParameterGuard = { name: 'o', subject: 'value', test: 'nullish', line: 2 };
    const STATUS: ParameterGuard = { name: 'o.status', subject: 'value', test: 'compare', operator: '===', literal: '"a"', line: 3 };
    const found = statesOf(['o'], [HELD, STATUS], [
      { case: 'a', notes: ["handed o=ref1 Object, o.status='a'"] },
      { case: 'b', notes: ["handed o=ref2 Object, o.status='b'"] },
    ]);
    const nothing = found.missing.find((state) => state.outcomes[0] === 'nullish');
    expect(nothing?.but.map((hand) => hand.name)).toEqual(['o']);
  });

  it('names no state no call can reach, a path holding a value below a parameter that holds none', () => {
    const HELD: ParameterGuard = { name: 'o', subject: 'value', test: 'nullish', line: 2 };
    const STATUS: ParameterGuard = { name: 'o.status', subject: 'value', test: 'compare', operator: '===', literal: '"a"', line: 3 };
    const found = statesOf(['o'], [HELD, STATUS], [
      { case: 'none', notes: ['handed o=null'] },
      { case: 'a', notes: ["handed o=ref1 Object, o.status='a'"] },
      { case: 'b', notes: ["handed o=ref2 Object, o.status='b'"] },
    ]);
    expect(found).toMatchObject({ missing: [], unreached: 0 });
  });
});
