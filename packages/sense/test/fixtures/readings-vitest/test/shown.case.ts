import { expect, it } from 'vitest';
import text from '../src/cart.ts?raw';

it('shows the text of the cart', () => {
  expect(text).toContain('return 0;');
});
