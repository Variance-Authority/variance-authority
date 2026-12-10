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
    const IS_ABC: ParameterGuard = { name: 's', subject: 'value', test: 'compare', operator: '===', literal: '"abc"', line: 3 };
    const states = statesOf([], [ABOVE_ZERO, IS_ABC], [
      { case: 'a', notes: [`handed n=5, s='ab${'c'.repeat(37)}…'`] },
      { case: 'b', notes: ["handed n=-1, s='abc'"] },
    ]);
    expect(states.reached).toEqual([{ outcomes: ['true', null], cases: ['a'] }, { outcomes: ['false', 'true'], cases: ['b'] }]);
    // Two ways of each parameter, so four states: the clipped value is no third way, and no gap is one of it.
    expect(states.unreached).toBe(3);
    expect(states.missing.flatMap((state) => state.outcomes)).not.toContain(null);
  });

  it('has no states for a function no guard reads a parameter of', () => {
    expect(statesOf([], [], [{ case: 'a', notes: ['handed n=5'] }])).toEqual({ axes: [], reached: [], missing: [], unreached: 0 });
  });

  it('names a way a handed value took by that value where its class goes both ways, not by a class the case already holds', () => {
    const PAST_B: ParameterGuard = { name: 't', subject: 'value', test: 'compare', operator: '>', literal: '"b"', line: 2 };
    const states = statesOf([], [PAST_B, NOT_S], [
      { case: 'A', notes: ["handed t='a', s='a'"] },
      { case: 'B', notes: ["handed t='c', s=''"] },
    ]);
    expect(states.missing.find((state) => state.outcomes.join() === 'true,truthy')).toEqual({ outcomes: ['true', 'truthy'], like: 'A', but: [{ name: 't', value: "'c'" }] });
  });

  it('names the state past a length limit no call crossed by a length past it', () => {
    const LIMIT: ParameterGuard = { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '100', line: 2 };
    const states = statesOf(['s'], [LIMIT], [{ case: 'a', notes: ["handed s='abc'"] }]);
    expect(states.missing).toContainEqual({ outcomes: ['true'], like: 'a', but: [{ name: 's', value: 'length 101' }] });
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
