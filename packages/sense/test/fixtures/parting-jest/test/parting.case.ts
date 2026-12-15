import { inStock } from '../src/stock';

jest.retryTimes(1);
let tries = 0;

// The first attempt reads the warm cache and fails; the retry reads the
// warehouse and passes. The two ran different code.
it('reads the stock', () => {
  tries += 1;
  expect(inStock(tries === 1)).toBe(3);
});

// Both attempts run the same code; only the clock tells them apart.
let calls = 0;
it('fails once over the same code', () => {
  calls += 1;
  expect(inStock(false) + (calls === 1 ? 1 : 0)).toBe(3);
});

it('runs once', () => {
  expect(inStock(false)).toBe(3);
});
