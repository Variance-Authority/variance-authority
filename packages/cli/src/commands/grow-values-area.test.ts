// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import type { Route, StoryEntry } from '@variance-authority/sense/story';
import { INDEX, PAY, block, growFixture } from './grow.fixture.js';

/** The stories the checkout holds, by case: each function of `charge.ts` it stopped at, with the notes said there. */
const told = vi.hoisted(() => ({
  stories: new Map<string, readonly { readonly name: string; readonly startLine: number; readonly endLine: number; readonly said: readonly string[] }[]>(),
}));

vi.mock('@variance-authority/sense/story', async (importActual) => {
  const actual = await importActual<typeof import('@variance-authority/sense/story')>();
  return {
    ...actual,
    listStories: (): StoryEntry[] => [...told.stories.keys()].map((key) => {
      const [file, name] = key.split('\0') as [string, string];
      return { path: key, file, name, visits: 1 };
    }),
    readRoute: (_root: string, path: string): Route => ({
      file: path.split('\0')[0]!,
      name: path.split('\0')[1]!,
      before: [],
      route: (told.stories.get(path) ?? []).map(({ name, startLine, endLine, said }) => ({
        repeat: [{ token: { place: { file: CHARGE, name, kind: 'function', at: `${CHARGE}#${name}/entry`, startLine, endLine }, entered: 1, arms: [], said } }],
        times: 1,
      })),
      files: [CHARGE],
      unresolved: [],
      untaken: [],
      untaped: 0,
      interleaved: 0,
    }),
  };
});

const CHARGE = 'packages/a/src/charge.ts';
const CHARGES = 'packages/a/src/pay.test.ts\0charges';
const USES = 'packages/b/src/use.test.ts\0uses fee';
const { checkout, grow } = growFixture();

describe('variance grow over an area, with no function named', () => {
  /** `charge` guards two parameters, `fee` one, and `tax` none. */
  const AREA = [
    'export function charge(n: number, s: string): number {',
    '  if (n > 0) return n;',
    '  if (!s) return 0;',
    '  return -1;',
    '}',
    'export function fee(f: number): number {',
    '  if (f > 0) return f;',
    '  return 0;',
    '}',
    'export function tax(t: number): number { return t; }',
    '',
  ].join('\n');
  const area = () => checkout({
    later: {
      pay: PAY,
      add: { [CHARGE]: AREA },
      suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 5, [0, 1]), block('fee', 6, 9, [0, 1]), block('tax', 10, 10, [0, 1])] }] } },
    },
  });
  const storied = () => {
    const stops = (n: number, s: string, f: number) => [
      { name: 'charge', startLine: 1, endLine: 5, said: [`handed n=${n}, s='${s}'`] },
      { name: 'fee', startLine: 6, endLine: 9, said: [`handed f=${f}`] },
      { name: 'tax', startLine: 10, endLine: 10, said: [`handed t=${f}`] },
    ];
    told.stories = new Map([[CHARGES, stops(5, 'a', 1)], [USES, stops(7, 'bc', 2)]]);
  };

  it('lists the values of every function its cases have stories of, in file and line order', async () => {
    const root = await area();
    storied();
    const { code, out, err } = await grow(root, '--file', CHARGE, '--format', 'json');
    expect(err).toBe('');
    expect(code).toBe(0);
    const values = (JSON.parse(out) as { values: { name: string; params: { name: string; unhanded: unknown[] }[] }[] }).values;
    expect(values.map((one) => [one.name, one.params.flatMap((param) => param.unhanded).length])).toEqual([['charge', 8], ['fee', 5], ['tax', 0]]);

    const text = (await grow(root, '--file', CHARGE)).out;
    expect(text).toContain([
      'Values: 2 of 3 functions were not handed a value a guard tells apart.',
      '  packages/a/src/charge.ts:1 charge, 2 stories',
      '    n: not handed, sent where no handed value went at line 2 (n > 0): 0 = fc.constant(0); neg = fc.double({ max: -Number.MIN_VALUE, noNaN: true }); NaN = fc.constant(Number.NaN); undefined = fc.constant(undefined); null = fc.constant(null)',
      '    s: not handed, sent where no handed value went at line 3 (s as a condition): \'\' = fc.constant(\'\'); undefined = fc.constant(undefined); null = fc.constant(null)',
      '  packages/a/src/charge.ts:6 fee, 2 stories',
      '    f: not handed, sent where no handed value went at line 7 (f > 0): 0 = fc.constant(0); neg = fc.double({ max: -Number.MIN_VALUE, noNaN: true }); NaN = fc.constant(Number.NaN); undefined = fc.constant(undefined); null = fc.constant(null)',
      '  1 more function whose guards tell apart nothing no case handed.',
    ].join('\n'));
  });

  it('lists no more functions than its limit, and counts the rest', async () => {
    const root = await area();
    storied();
    const text = (await grow(root, '--file', CHARGE, '--limit', '1')).out;
    expect(text).toContain([
      '    s: not handed, sent where no handed value went at line 3 (s as a condition): \'\' = fc.constant(\'\'); undefined = fc.constant(undefined); null = fc.constant(null)',
      '  1 more function not handed one; --limit widens it, and --format json lists every one.',
    ].join('\n'));
    expect(text).not.toContain('fee, 2 stories');
  });

  it('counts a generator and a function no case ran apart from those whose guards tell apart nothing', async () => {
    const root = await checkout({
      later: {
        pay: PAY,
        add: { [CHARGE]: `${AREA}export function* ids(): Generator<number> { yield 1; }\nexport function spare(x: number): number { return x > 0 ? x : 0; }\n` },
        suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 5, [0, 1]), block('fee', 6, 9, [0, 1]), block('tax', 10, 10, [0, 1]), block('ids', 11, 11, [0, 1]), block('spare', 12, 12, [])] }] } },
      },
    });
    storied();
    const text = (await grow(root, '--file', CHARGE)).out;
    expect(text).toContain([
      '  1 more function whose guards tell apart nothing no case handed.',
      '  1 generator, whose calls the story tap hands nothing of.',
      '  1 function no case of the record ran, so no story can say.',
    ].join('\n'));
  });

  it('says on each function of a folder how many stories reached it and how many classes none handed, or that it is a generator', async () => {
    const root = await checkout({
      later: {
        pay: PAY,
        add: { [CHARGE]: `${AREA}export function* ids(): Generator<number> { yield 1; }\n` },
        suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 5, [0, 1]), block('fee', 6, 9, [0, 1]), block('tax', 10, 10, [0, 1]), block('ids', 11, 11, [0, 1])] }] } },
      },
    });
    storied();
    const text = (await grow(root, '--file', 'packages/a/src', '--limit', '20')).out;
    expect(text).toContain('  packages/a/src/charge.ts:1-5 charge, 5 lines: C (provisional), next: breaks a kept `proves` verdict caught; 1 own case, 1 case of other packages; 2 stories, 8 classes not handed; no verdict');
    expect(text).toContain('  packages/a/src/charge.ts:10-10 tax, 1 line: C (provisional), next: breaks a kept `proves` verdict caught; 1 own case, 1 case of other packages; 2 stories, 0 classes not handed; no verdict');
    expect(text).toContain('  packages/a/src/charge.ts:11-11 ids, 1 line: C (provisional), next: breaks a kept `proves` verdict caught; 1 own case, 1 case of other packages; a generator; no verdict');
  });

  it('counts a function no story reached as unread, with the test files that record one', async () => {
    const root = await area();
    told.stories = new Map();
    const text = (await grow(root, '--file', CHARGE)).out;
    expect(text).toContain('Values: 3 functions unread, as no story says what they were handed: run packages/a/src/pay.test.ts, packages/b/src/use.test.ts with VARIANCE_AUTHORITY_STORY=1 to record them.');
  });

  it('names no more test files to record than its limit, and says how many a story kept only part of', async () => {
    const root = await area();
    told.stories = new Map();
    expect((await grow(root, '--file', CHARGE, '--limit', '1')).out)
      .toContain('Values: 3 functions unread, as no story says what they were handed: run packages/a/src/pay.test.ts and 1 more test file with VARIANCE_AUTHORITY_STORY=1 to record them.');
    storied();
    told.stories.set(CHARGES, [{ name: 'charge', startLine: 1, endLine: 5, said: ['handed n=5, s=\'a…'] }]);
    expect((await grow(root, '--file', CHARGE)).out).toContain('  packages/a/src/charge.ts:1 charge, 2 stories, 1 kept only part of what was recorded, so a class in what it dropped is not listed');
  });

  it('counts the functions whose guards were not read apart, naming no class unhanded, when the text does not parse', async () => {
    const root = await checkout({
      later: {
        pay: PAY,
        add: { [CHARGE]: `${AREA}}\n` },
        suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 5, [0, 1]), block('fee', 6, 9, [0, 1]), block('tax', 10, 10, [0, 1])] }] } },
      },
    });
    storied();
    expect((await grow(root, '--file', CHARGE)).out).toContain('\nValues: 3 functions whose guards were not read, so no class is named as not handed; --format json says why.\n');
  });
});
