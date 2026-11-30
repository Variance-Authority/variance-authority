import { describe, expect, it } from 'vitest';
import { packWithin, type PackItem } from './orient-budget.js';

/**
 * The packing `variance ask orient --budget` answers with, held without a
 * repository: the items and their lines are what the shell read from the
 * index, the journeys and the checkout, so what is pinned is the order, the
 * cut and the names of what did not fit.
 */

/** What the whole answer costs, as the answer estimates it: its characters and the last newline over four. */
const tokens = (answer: string): number => Math.ceil((answer.length + 1) / 4);

/** `count` lines of `width` characters each, a newline included: `width / 4` tokens a line. */
const lines = (count: number, width = 40): readonly string[] => Array.from({ length: count }, (_, at) => `${String(at).padEnd(width - 1, '.')}`);

const item = (file: string, line: number, count: number, role: string, width = 40): PackItem => ({ file, line, end: line + count - 1, role, text: lines(count, width) });

const target = item('src/cart.ts', 10, 5, 'function total, holding line 12');
const caller = item('src/checkout.ts', 3, 4, 'caller pay, which 9 cases took');
const callee = item('src/tax.ts', 1, 3, 'callee tax, which 7 cases took');
const wide = item('src/cart.ts', 10, 12, 'function total, holding line 12');
const test = item('test/cart.test.ts', 5, 3, 'case `adds tax`, which ran the line');

describe('a line packed within a budget', () => {
  it('holds the declaration, then the caller and the callee in the order given, then the case, and nothing else', () => {
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [caller, callee, test] }], 1000);

    expect(answer.split('\n')[0]).toBe(`Packed within 1000 tokens, estimated as characters over four: ${tokens(answer)} used.`);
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
    const answer = packWithin([{ said: 'src/cart.ts:12', target: wide, around: [big, small] }], 250);

    // The declaration costs 130 with its heading, and is the cap: the caller's 95 is under it, but more than is left.
    expect(answer).not.toContain('==> src/big.ts');
    expect(answer).toContain('==> src/tax.ts:1-2');
    expect(answer).toMatch(/Not packed:\n {2}src\/big\.ts:20-27 {2}caller big, which 9 cases took: 95 tokens, more than the \d+ left/u);
    expect(tokens(answer)).toBeLessThanOrEqual(250);
  });

  it('cuts a neighbour larger than the cap at a line, and names the lines it left out', () => {
    const long = item('src/long.ts', 1, 20, 'callee long, which 2 cases took');
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [long] }], 1000);

    // The cap is a tenth of the budget, 100 tokens, or the declaration's own 60 when larger: its heading and seven lines.
    expect(answer).toContain('==> src/long.ts:1-7  callee long, which 2 cases took; lines 8-20 left out, 130 tokens <==');
  });

  it('cuts a declaration larger than the budget at a line, and names the lines it left out', () => {
    const answer = packWithin([{ said: 'src/cart.ts:12', target: wide, around: [caller] }], 150);

    expect(tokens(answer)).toBeLessThanOrEqual(150);
    expect(answer).toMatch(/^==> src\/cart\.ts:10-(\d+) {2}function total, holding line 12; lines \d+-21 left out, \d+ tokens <==$/mu);
    expect(answer).toMatch(/Not packed:\n {2}src\/checkout\.ts:3-6 {2}caller pay, which 9 cases took: \d+ tokens, (with none left|more than the \d+ left)/u);
  });

  it('cuts a declaration around the asked line when its first lines would leave the line out, and names the lines left out on each side', () => {
    const long = { ...item('src/cart.ts', 10, 10, 'function total, holding line 17'), holds: 17 };
    const answer = packWithin([{ said: 'src/cart.ts:17', target: long, around: [] }], 100);

    expect(answer).toContain('==> src/cart.ts:16-18  function total, holding line 17; lines 10-15 and 19 left out, 70 tokens <==');
  });

  it('names a declaration whose asked line alone does not fit, with what that line needs, rather than packing lines that leave it out', () => {
    const text = lines(10).map((line, at) => (at === 7 ? 'x'.repeat(2000) : line));
    const long = { ...item('src/cart.ts', 10, 10, 'function total, holding line 17'), holds: 17, text };
    const answer = packWithin([{ said: 'src/cart.ts:17', target: long, around: [] }], 200);

    expect(answer).not.toContain('==> src/cart.ts');
    expect(answer).toMatch(/Not packed:\n {2}src\/cart\.ts:10-19 {2}function total, holding line 17: line 17 alone costs 501 tokens, more than a budget of 200 holds; read it apart$/mu);
  });

  it('drops a neighbour the packed slice of the declaration holds, and packs or names one the cut left out', () => {
    const long = { ...item('src/cart.ts', 10, 20, 'function total, holding line 27'), holds: 27 };
    const inside = item('src/cart.ts', 26, 2, 'callee near, called in 4 cases');
    const outside = item('src/cart.ts', 11, 2, 'callee far, called in 3 cases');
    const answer = packWithin([{ said: 'src/cart.ts:27', target: long, around: [inside, outside] }], 200);

    expect(answer).toMatch(/^==> src\/cart\.ts:\d+-\d+ {2}function total, holding line 27; lines 10-\d+ (and \d+(-\d+)? )?left out/mu);
    expect(answer).not.toContain('callee near');
    expect(answer).not.toContain('packed above');
    expect(answer).toMatch(/^(==> src\/cart\.ts:11-12 {2}callee far, called in 3 cases <==| {2}src\/cart\.ts:11-12 {2}callee far, called in 3 cases: .+)$/mu);
  });

  it('names a neighbour given no text with its reason, and counts a note too long for what is left rather than printing it', () => {
    const moved: PackItem = { file: 'src/tax.ts', line: 1, end: 3, role: 'callee tax, which 7 cases took', unread: 'changed since the recording' };
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [moved], notes: ['x'.repeat(2000)] }], 200);

    expect(answer).toMatch(/^ {2}src\/tax\.ts:1-3 {2}callee tax, which 7 cases took: changed since the recording$/mu);
    expect(answer).not.toContain('xxxx');
    expect(answer).toMatch(/^ {2}1 more not named here, as the budget ran out$/mu);
    expect(tokens(answer)).toBeLessThanOrEqual(200);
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
    expect(answer).toContain('src/cart.ts:40: src/long.ts:1-20 is packed above, as lines 1-7');
  });

  it('counts the whole answer against the budget, headings, notes and the names of what did not fit included, and counts the names it had no room for', () => {
    const many = Array.from({ length: 40 }, (_, at) => item(`src/n${at}.ts`, 1, 30, `caller n${at}, which 1 case took`));
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: many, notes: ['a note about the ask'] }], 200);
    const whole = Math.ceil((answer.length + 1) / 4);

    expect(whole).toBeLessThanOrEqual(200);
    expect(answer.split('\n')[0]).toBe(`Packed within 200 tokens, estimated as characters over four: ${whole} used.`);
    expect(answer).toMatch(/^ {2}\d+ more not named here, as the budget ran out$/mu);
  });

  it('refuses a budget too small to hold the answer\'s own lines', () => {
    expect(() => packWithin([{ said: 'src/cart.ts:12', target, around: [] }], 10)).toThrow(/holds nothing/u);
  });

  it('names a later asked line the slice packed for an earlier one leaves out, rather than calling it packed above', () => {
    const long = (holds: number): PackItem => ({ ...item('src/cart.ts', 10, 20, `function total, holding line ${holds}`), holds });
    const answer = packWithin(
      [
        { said: 'src/cart.ts:11', target: long(11), around: [] },
        { said: 'src/cart.ts:27', target: long(27), around: [] },
      ],
      200,
    );

    expect(answer).toMatch(/^==> src\/cart\.ts:10-\d+ {2}function total, holding line 11; lines \d+-29 left out/mu);
    expect(answer).not.toContain('is packed above');
    expect(answer).toMatch(/^ {2}src\/cart\.ts:10-29 {2}function total, holding line 27: \d+ tokens, (with none left|more than the \d+ left)$/mu);
    expect(tokens(answer)).toBeLessThanOrEqual(200);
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

    expect(answer.split('\n').filter((line) => line.startsWith('==> '))).toHaveLength(3);
    expect(answer).toContain('src/cart.ts:13: src/cart.ts:10-14 is packed above');
    expect(answer).toContain('src/cart.ts:13: src/checkout.ts:3-6 is packed above');
  });

  it('says why no neighbour was read when the journeys could not answer', () => {
    const answer = packWithin([{ said: 'src/cart.ts:12', target, around: [], notes: ['no recorded neighbour or case is packed: no suite has prepared journeys; `variance index` prepares them'] }], 1000);

    expect(answer).toContain('src/cart.ts:12: no recorded neighbour or case is packed: no suite has prepared journeys; `variance index` prepares them');
  });
});
it('packs each asked declaration before condition qualification notes', () => {
  const text = ['export function decide() {', '  if (first || second || third) return true;', '  return false;', '}'];
  const asks = ['src/1.ts', 'src/2.ts'].map((file) => ({
    said: `${file}:2`,
    target: { file, line: 1, end: 4, holds: 2, role: 'function decide, holding line 2', text },
    around: [],
    notes: ['first', 'second', 'third'].map((name) => `condition value ${name}: no same-file const initializer is read`),
  }));
  const answer = packWithin(asks, 160);
  expect(answer).toContain('==> src/1.ts:1-4');
  expect(answer).toContain('==> src/2.ts:1-4');
  expect(tokens(answer)).toBeLessThanOrEqual(160);
});
it('keeps later asked declarations before a long dependency and still fits a short dependency', () => {
  const first = item('src/first.ts', 1, 2, 'function first');
  const second = item('src/second.ts', 1, 2, 'function second');
  const long = item('src/constants.ts', 1, 80, 'condition constant lookup, source initializer');
  const asks = (dependency: PackItem) => [
    { said: 'src/first.ts:1', target: first, dependencies: [dependency], around: [] },
    { said: 'src/second.ts:1', target: second, around: [] },
  ];
  const answer = packWithin(asks(long), 200);
  expect(answer).toContain('==> src/second.ts:1-2');
  expect(answer).toContain(second.text!.join('\n'));
  expect(tokens(answer)).toBeLessThanOrEqual(200);
  const short = { ...long, end: 1, text: ['const lookup = /hello/;'] };
  const withShort = packWithin(asks(short), 200);
  expect(withShort).toContain('==> src/second.ts:1-2');
  expect(withShort).toContain(second.text!.join('\n'));
  expect(withShort).toContain('const lookup = /hello/;');
});

it('packs complete source and neighbours without a limit, with unknowns still qualified', () => {
  const large = item('src/cart.ts', 1, 300, 'function total');
  const neighbour = item('src/caller.ts', 1, 400, 'caller pay');
  const unread: PackItem = { file: 'src/stale.ts', line: 1, end: 3, role: 'callee stale', unread: 'changed since the recording' };
  const answer = packWithin([{ said: 'src/cart.ts:2', target: large, around: [neighbour, unread], notes: ['condition value remote: no same-file const initializer is read'] }], null);
  expect(tokens(answer)).toBeGreaterThan(2000);
  expect(answer).toContain(large.text!.join('\n'));
  expect(answer).toContain(neighbour.text!.join('\n'));
  expect(answer).not.toContain('left out');
  expect(answer).toContain('changed since the recording');
  expect(answer).toContain('condition value remote: no same-file const initializer is read');
  expect(answer.split('\n')[0]).toBe(`Packed without a token limit, estimated as characters over four: ${tokens(answer)} used.`);
});
