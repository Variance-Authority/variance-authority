import { expect, it } from 'vitest';
import * as many from '../src/many.js';

const read = [many.f00, many.f01, many.f02, many.f03, many.f04, many.f05, many.f06, many.f07, many.f08, many.f09, many.f10, many.f11, many.f12, many.f13, many.f14, many.f15, many.f16, many.f17, many.f18, many.f19];

it('reads what each of the first twenty returns', () => {
  read.forEach((f, at) => expect(f(1)).toBe(1 + at));
});

it('calls every function and reads nothing', () => {
  [...read, many.f20].forEach((f) => f(1));
});

it('reads what the module computed as it loaded, and computes it again', () => {
  expect(many.LOADED).toBe(7);
  expect(many.boot()).toBe(7);
});
