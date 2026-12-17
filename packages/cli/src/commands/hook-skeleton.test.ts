import { describe, expect, it } from 'vitest';
import type { Held, Outline } from '@variance-authority/package/outline';
import { SKELETON_CHARS, skeletonOf } from './hook-skeleton.js';

function held(over: Partial<Held> & Pick<Held, 'head' | 'first' | 'last'>): Held {
  return { exported: false, members: [], holds: [], uses: [], ...over };
}

function outline(holds: readonly Held[], imports: Outline['imports'] = []): Outline {
  return { lines: 900, imports, holds };
}

describe('the skeleton of a file', () => {
  it('gives each declaration its range, what it says, what it uses and what stands inside it', () => {
    const text = skeletonOf(
      outline(
        [
          held({ name: 'LIMIT', head: 'const LIMIT', first: 3, last: 3 }),
          held({
            name: 'pay',
            head: 'export function pay(sum: number): Receipt',
            first: 6,
            last: 80,
            says: 'Pays the sum.',
            uses: ['read', 'LIMIT'],
            holds: [held({ head: 'if (sum > LIMIT) {', first: 10, last: 40 })],
          }),
          held({ name: 'Till', head: 'interface Till', first: 82, last: 85, members: [{ name: 'sum', line: 83 }, { name: 'open', line: 84 }] }),
        ],
        [{ from: './read.js', names: ['read'], line: 1, exported: false }],
      ),
      'src/pay.ts',
    );

    expect(text).toBe(
      [
        '[src/pay.ts has 900 lines, and this is its skeleton, not its text: line ranges, declarations and what each uses. Read the range you need. For the whole text, repeat the same call or ask for lines 1–900.]',
        '1 import ./read.js: read',
        '3 const LIMIT',
        '6–80 export function pay(sum: number): Receipt',
        '  // Pays the sum.',
        '  uses LIMIT, read',
        '  10–40 if (sum > LIMIT) {',
        '82–85 interface Till',
        '  has sum, open',
      ].join('\n'),
    );
  });

  it('cuts a long list of names, and says how many more there are', () => {
    const uses = Array.from({ length: 60 }, (_, at) => `helper${at}`);
    const line = (skeletonOf(outline([held({ name: 'all', head: 'function all()', first: 1, last: 90, uses })]), 'src/all.ts') ?? '').split('\n').find((one) => one.includes('uses ')) ?? '';

    const [, shown = '', more] = /uses (.*) and (\d+) more$/.exec(line) ?? [];
    expect(shown.split(', ')).toEqual(uses.slice(0, uses.length - Number(more)));
  });

  it('gives no detail of a declaration it left out', () => {
    const kept = Array.from({ length: 400 }, (_, at) => held({ name: `kept${at}`, head: `function kept${at}`, first: at * 10 + 1, last: at * 10 + 9 }));
    const dropped = held({ name: 'dropped', head: 'function dropped(value: number): number', first: 5000, last: 5001, says: 'Is not here.' });
    const text = skeletonOf(outline([...kept, dropped]), 'src/many.ts') ?? '';

    expect(text).toContain('function kept0');
    expect(text).not.toMatch(/dropped|value: number|Is not here/);
  });

  it('keeps every declaration and drops detail first when there is not room for all of it', () => {
    const many = Array.from({ length: 80 }, (_, at) =>
      held({ name: `step${at}`, head: `function step${at}(value: number): number`, first: at * 10 + 1, last: at * 10 + 9, says: `Takes step ${at} of the long way from one end of the file to the other.`, uses: ['one', 'two'] }),
    );
    const text = skeletonOf(outline(many), 'src/steps.ts') ?? '';

    expect(text.length).toBeLessThanOrEqual(SKELETON_CHARS);
    expect(text.length).toBeGreaterThan(SKELETON_CHARS * 0.9);
    for (const one of many) expect(text).toContain(`${one.first}–${one.last} function ${one.name}`);
    expect(text).toMatch(/Left out for length: .*\d+ doc sentences/);
  });

  it('drops the shortest declarations when their lines alone do not fit, and counts them', () => {
    const many = Array.from({ length: 400 }, (_, at) => held({ name: `step${at}`, head: `function step${at}(value: number): number`, first: at * 10 + 1, last: at * 10 + (at % 2 === 0 ? 2 : 9) }));
    const text = skeletonOf(outline(many), 'src/steps.ts') ?? '';

    expect(text.length).toBeLessThanOrEqual(SKELETON_CHARS);
    const shown = many.filter((one) => text.includes(`\n${one.first}–${one.last} `));
    expect(shown.every((one) => one.last - one.first === 8)).toBe(true);
    expect(text).toContain(`${400 - shown.length} declarations`);
  });

  it('keeps the whole name of a declaration whose signature is squeezed out', () => {
    const long = Array.from({ length: 60 }, (_, at) => held({ name: `step${at}`, head: `function step${at}(${'value: number, '.repeat(8)})`, first: at * 10 + 1, last: at * 10 + 9 }));
    const short = [['port', 'export const port'], ['on', 'export function on(value: number)'], ['c', 'const c'], ['f', 'function f(value: number)']].map(([name, head], at) => held({ name, head: head as string, first: 900 + at, last: 900 + at }));
    const text = skeletonOf(outline([...long, ...short]), 'src/steps.ts') ?? '';

    expect(text.split('\n').filter((row) => row.startsWith('90'))).toEqual(['900 export const port', '901 export function on', '902 const c', '903 function f']);
  });

  it('has nothing to show for a file that declares nothing', () => {
    expect(skeletonOf(outline([]), 'src/empty.ts')).toBeUndefined();
  });
});
