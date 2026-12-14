import { expect, it } from 'vitest';
import { a, b, firstNegative, fromChoice } from '../src/loop-guard.js';

it('takes the branch', () => {
  expect(firstNegative([-2])).toBe(-2);
});

it('reaches the condition without taking it', () => {
  expect(firstNegative([5])).toBe(0);
});

it('calls the function without entering the loop', () => {
  expect(firstNegative([])).toBe(0);
});

it('takes the first callback branch', () => {
  expect(fromChoice([-1], true)).toBe(-1);
});

it('takes the other side of the first callback branch', () => {
  expect(fromChoice([1], true)).toBe(0);
});

it('takes the second callback branch', () => {
  expect(fromChoice([-1], false)).toBe(-2);
});

it('calls the function without entering either callback', () => {
  expect(fromChoice([], true)).toBe(0);
});

it('calls a', () => {
  expect(a(1)).toBe(1);
});

it('calls b', () => {
  expect(b(1)).toBe(5);
});
