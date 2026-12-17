/** Readings a comparison is tested on, built by hand over two files: one whose regions the record holds, one whose it does not. */
import type { Loaded } from '../compare.js';
import type { Region } from '../story-regions.js';

export const ROOT = '/checkout';

/** `cart.ts`: a function holding a loop with an `if` in it, and a helper. */
export const CART: Region[] = [
  { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 40 },
  { kind: 'function', name: 'removeItem', path: 'entry', startLine: 12, endLine: 30 },
  { kind: 'loop', name: 'removeItem', path: 'for#0/body', startLine: 18, endLine: 20 },
  { kind: 'branch', name: 'removeItem', path: 'for#0/body/if#0/then', startLine: 19, endLine: 19 },
  { kind: 'function', name: 'price', path: 'entry', startLine: 32, endLine: 36 },
];

/** One reading over `cart.ts` (0–4) and `format.ts` (5–6, no regions held), from ordinals and what was said after how many visits. */
export function reading(visits: number[], said: [number, string][] = [], stopped = false, before: number[] = [], name = 'cart > removes the last item'): Loaded {
  return {
    story: {
      file: '/checkout/src/cart.test.ts',
      name,
      rows: [['src/cart.ts', 5], ['src/format.ts', 2]],
      before: Int32Array.from(before),
      visits: Int32Array.from(visits),
      untaped: 0,
      interleaved: 0,
      notes: said,
      beforeNotes: [],
      lines: [],
      beforeLines: [],
      unnoted: 0,
      stopped,
    },
    files: ['src/cart.ts', 'src/format.ts'],
    regions: [CART, undefined],
  };
}

/** {@link reading} of a case that ran in pages: test lines and the realm parts the page story says. */
export function paged(visits: number[], lines: [number, number, number][], parts: [number, number, number, number][], said: [number, string][] = []): Loaded {
  const read = reading(visits, said);
  return { ...read, story: { ...read.story, lines, parts } };
}

export const passed = (...readings: Loaded[]) => ({ name: 'passed', readings });
export const threw = (...readings: Loaded[]) => ({ name: 'threw', readings });
