import { describe, expect, it } from 'vitest';
import { packWithin, type PackItem } from './orient-budget.js';

/**
 * The packing `variance ask orient --budget` answers with, held without a
 * repository: the items and their lines are what the shell read from the
 * index, the journeys and the checkout, so what is pinned is the order, the
 * cut and the names of what did not fit.
 */

/** `count` lines of `width` characters each, a newline included: `width / 4` tokens a line. */
const lines = (count: number, width = 40): readonly string[] => Array.from({ length: count }, (_, at) => `${String(at).padEnd(width - 1, '.')}`);

const item = (file: string, line: number, count: number, role: string, width = 40): PackItem => ({ file, line, end: line + count - 1, role, text: lines(count, width) });

const target = item('src/cart.ts', 10, 5, 'function total, holding line 12');
const caller = item('src/checkout.ts', 3, 4, 'caller pay, which 9 cases took');
const callee = item('src/tax.ts', 1, 3, 'callee tax, which 7 cases took');
const test = item('test/cart.test.ts', 5, 3, 'case `adds tax`, which ran the line');

describe('a line packed within a budget', () => {
  it('holds the declaration, then the caller and the callee in the order given, then the case, and nothing else', () => {
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [caller, callee, test] }], 1000);

    expect(answer.split('\n')[0]).toBe('Packed within 1000 tokens, estimated as characters over four: 150 used.');
    const heads = answer.split('\n').filter((line) => line.startsWith('==> '));
    expect(heads).toEqual([
      '==> src/cart.ts:10-14  function total, holding line 12 <==',
      '==> src/checkout.ts:3-6  caller pay, which 9 cases took <==',
      '==> src/tax.ts:1-3  callee tax, which 7 cases took <==',
      '==> test/cart.test.ts:5-7  case `adds tax`, which ran the line <==',
    ]);
    expect(answer).toContain(`==> src/cart.ts:10-14  function total, holding line 12 <==\n${target.text!.join('\n')}\n`);
    expect(answer).not.toContain('Not packed');
  });

  it('names a neighbour that does not fit what is left by its path, lines and tokens, and packs the next that does', () => {
    const big = item('src/big.ts', 20, 8, 'caller big, which 9 cases took');
    const small = item('src/tax.ts', 1, 2, 'callee tax, which 7 cases took');
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [big, small] }], 70);

    expect(answer).not.toContain('==> src/big.ts');
    expect(answer).toContain('==> src/tax.ts:1-2');
    expect(answer).toContain('Not packed:\n  src/big.ts:20-27  caller big, which 9 cases took: 80 tokens, more than the 20 left');
  });

  it('cuts a neighbour larger than the cap at a line, and names the lines it left out', () => {
    const long = item('src/long.ts', 1, 20, 'callee long, which 2 cases took');
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [long] }], 1000);

    // The cap is a tenth of the budget, 100 tokens, or the declaration's own 50 when larger: ten lines.
    expect(answer).toContain('==> src/long.ts:1-10  callee long, which 2 cases took; lines 11-20 left out, 100 tokens <==');
  });

  it('cuts a declaration larger than the budget at a line, and names the lines it left out', () => {
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [caller] }], 30);

    expect(answer.split('\n')[0]).toBe('Packed within 30 tokens, estimated as characters over four: 30 used.');
    expect(answer).toContain('==> src/cart.ts:10-12  function total, holding line 12; lines 13-14 left out, 20 tokens <==');
    expect(answer).toContain('Not packed:\n  src/checkout.ts:3-6  caller pay, which 9 cases took: 40 tokens, with none left');
  });

  it('cuts a declaration around the asked line when its first lines would leave the line out, and names the lines left out on each side', () => {
    const long = { ...item('src/cart.ts', 10, 10, 'function total, holding line 17'), holds: 17 };
    const answer = packWithin([{ said: 'src/cart.ts:17', target: long, around: [] }], 30);

    expect(answer).toContain('==> src/cart.ts:16-18  function total, holding line 17; lines 10-15 and 19 left out, 70 tokens <==');
  });

  it('names a range packed cut for an earlier line as packed above, not packed again', () => {
    const long = item('src/long.ts', 1, 20, 'callee long, which 2 cases took');
    const answer = packWithin(
      [
        { said: 'src/cart.ts:12', target, around: [long] },
        { said: 'src/cart.ts:40', target: item('src/cart.ts', 40, 2, 'function fee, holding line 40'), around: [long] },
      ],
      1000,
    );

    expect(answer.split('\n').filter((line) => line.startsWith('==> src/long.ts'))).toHaveLength(1);
    expect(answer).toContain('src/cart.ts:40: src/long.ts:1-20 is packed above, as lines 1-10');
  });

  it('gives a file changed since indexing no text, and says why', () => {
    const changed: PackItem = { file: 'src/cart.ts', line: 12, end: 12, role: 'line 12', unread: 'changed since the index parsed it, so its lines may have moved; `variance index` updates it' };
    const answer = packWithin([{ said: 'src/cart.ts:12', target: changed, around: [] }], 1000);

    expect(answer).not.toContain('==> ');
    expect(answer).toContain('Not packed:\n  src/cart.ts:12  line 12: changed since the index parsed it, so its lines may have moved; `variance index` updates it');
  });

  it('packs a range once when several asked lines reach it, and says it was packed above', () => {
    const answer = packWithin(
      [
        { said: 'src/cart.ts:12', target, around: [caller, test] },
        { said: 'src/cart.ts:13', target: { ...target, role: 'function total, holding line 13' }, around: [caller, test] },
      ],
      1000,
    );

    expect(answer.split('\n')[0]).toBe('Packed within 1000 tokens, estimated as characters over four: 120 used.');
    expect(answer.split('\n').filter((line) => line.startsWith('==> '))).toHaveLength(3);
    expect(answer).toContain('src/cart.ts:13: src/cart.ts:10-14 is packed above');
    expect(answer).toContain('src/cart.ts:13: src/checkout.ts:3-6 is packed above');
  });

  it('says why no neighbour was read when the journeys could not answer', () => {
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [], notes: ['no recorded neighbour or case is packed: no suite has prepared journeys; `variance index` prepares them'] }], 1000);

    expect(answer).toContain('src/cart.ts:12: no recorded neighbour or case is packed: no suite has prepared journeys; `variance index` prepares them');
  });
});
