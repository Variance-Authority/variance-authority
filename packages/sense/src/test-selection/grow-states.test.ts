import { describe, expect, it } from 'vitest';
import { statesOf } from './grow-states.js';
import type { ParameterGuard } from './grow-values.js';

const LOADING: ParameterGuard = { name: 'loading', subject: 'value', test: 'truthy', line: 2 };
const ERROR: ParameterGuard = { name: 'error', subject: 'value', test: 'nullish', line: 3 };
const ABOVE_ZERO: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '>', literal: '0', line: 2 };
const NOT_S: ParameterGuard = { name: 's', subject: 'value', test: 'truthy', line: 3 };

describe('the states a function\'s calls reached, and those its guards allow that none did', () => {
  it('names each call\'s state by where every guard sent it, and a state no call reached with the case it is one value from', () => {
    const states = statesOf([LOADING, ERROR], [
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
      missing: [{ outcomes: ['truthy', 'held'], like: 'shows the spinner', but: [{ name: 'error', class: 'Error' }] }],
    });
  });

  it('fills a gap with a class no case handed where no handed value reaches it', () => {
    const states = statesOf([ABOVE_ZERO, NOT_S], [
      { case: 'a', notes: ["handed n=5, s='a'"] },
      { case: 'b', notes: ["handed n=7, s='bc'"] },
    ]);
    expect(states.reached).toEqual([{ outcomes: ['true', 'truthy'], cases: ['a', 'b'] }]);
    expect(states.missing).toEqual([
      { outcomes: ['false', 'truthy'], like: 'a', but: [{ name: 'n', class: '0' }] },
      { outcomes: ['true', 'falsy'], like: 'a', but: [{ name: 's', class: "''" }] },
      { outcomes: ['false', 'falsy'], like: 'a', but: [{ name: 'n', class: '0' }, { name: 's', class: "''" }] },
    ]);
  });

  it('reads each call of a case apart, so one case that reaches two states reaches both', () => {
    const states = statesOf([NOT_S], [{ case: 'a', notes: ["handed s='a'", "handed s=''"] }]);
    expect(states.reached).toEqual([{ outcomes: ['truthy'], cases: ['a'] }, { outcomes: ['falsy'], cases: ['a'] }]);
    expect(states.missing).toEqual([]);
  });

  it('leaves a guard whose parameter a call\'s note does not show unread for that call, and asks nothing of it', () => {
    const states = statesOf([ABOVE_ZERO, NOT_S], [{ case: 'a', notes: ['handed n=5'] }]);
    expect(states.reached).toEqual([{ outcomes: ['true', null], cases: ['a'] }]);
    expect(states.missing).toEqual([{ outcomes: ['false', null], like: 'a', but: [{ name: 'n', class: '0' }] }]);
  });

  it('has no states for a function no guard reads a parameter of', () => {
    expect(statesOf([], [{ case: 'a', notes: ['handed n=5'] }])).toEqual({ axes: [], reached: [], missing: [] });
  });
});
