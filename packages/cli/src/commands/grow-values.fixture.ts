// compass: variance-authority.reach
import { expect } from 'vitest';
import { INDEX, PAY, block, growFixture } from './grow.fixture.js';
import { CHARGE } from './grow-values-route.fixture.js';

/** `n` tested against zero on line 2, `s` as a condition on line 3, `note` read by nothing. */
export const CHARGE_TEXT = [
  'export function charge(n: number, s: string, note: string): number {',
  '  if (n > 0) return n;',
  '  if (!s) return 0;',
  '  console.log(note);',
  '  return -1;',
  '}',
  '',
].join('\n');
export const CHARGES = 'packages/a/src/pay.test.ts\0charges';
export const USES = 'packages/b/src/use.test.ts\0uses fee';

export const { checkout, grow } = growFixture();
export const charges = { file: 'packages/a/src/pay.test.ts', name: 'charges' };
export const usesFee = { file: 'packages/b/src/use.test.ts', name: 'uses fee' };

/** The checkout with `charge.ts` recorded beside `pay.ts`, entered by both cases. */
export const charged = (text = CHARGE_TEXT) => checkout({
  later: {
    pay: PAY,
    add: { [CHARGE]: text },
    suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 6, [0, 1])] }] } },
  },
});

export const values = async (root: string) => {
  const { code, out, err } = await grow(root, '--file', CHARGE, '--function', 'charge', '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return (JSON.parse(out) as { values: unknown }).values;
};
