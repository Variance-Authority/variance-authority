// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import type { Route, StoryEntry } from '@variance-authority/sense/story';
import { INDEX, PAY, block, growFixture } from './grow.fixture.js';

/** The stories the checkout holds, by case, each a list of `handed` notes said at `charge`'s stop. */
const told = vi.hoisted(() => ({ stories: new Map<string, readonly string[]>(), untaped: 0, unnoted: new Map<string, number>() }));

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
      route: [{
        repeat: [{
          token: {
            place: { file: CHARGE, name: 'charge', kind: 'function', at: `${CHARGE}#charge/entry`, startLine: 1, endLine: 6 },
            entered: 1,
            arms: [],
            said: told.stories.get(path) ?? [],
          },
        }],
        times: 1,
      }],
      files: [CHARGE],
      unresolved: [],
      untaken: [],
      untaped: told.untaped,
      ...(told.unnoted.has(path) ? { unnoted: told.unnoted.get(path)! } : {}),
      interleaved: 0,
    }),
  };
});

const CHARGE = 'packages/a/src/charge.ts';
/** `n` tested against zero on line 2, `s` as a condition on line 3, `note` read by nothing. */
const CHARGE_TEXT = [
  'export function charge(n: number, s: string, note: string): number {',
  '  if (n > 0) return n;',
  '  if (!s) return 0;',
  '  console.log(note);',
  '  return -1;',
  '}',
  '',
].join('\n');
const CHARGES = 'packages/a/src/pay.test.ts\0charges';
const USES = 'packages/b/src/use.test.ts\0uses fee';

const { checkout, grow } = growFixture();
const charges = { file: 'packages/a/src/pay.test.ts', name: 'charges' };
const usesFee = { file: 'packages/b/src/use.test.ts', name: 'uses fee' };

/** The checkout with `charge.ts` recorded beside `pay.ts`, entered by both cases. */
const charged = (text = CHARGE_TEXT) => checkout({
  later: {
    pay: PAY,
    add: { [CHARGE]: text },
    suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 6, [0, 1])] }] } },
  },
});

const values = async (root: string) => {
  const { code, out, err } = await grow(root, '--file', CHARGE, '--function', 'charge', '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return (JSON.parse(out) as { values: unknown }).values;
};

describe('variance grow --function, on what its cases handed', () => {
  it('names the classes no case handed that a guard sends where no handed value went, and only what was handed where no guard reads', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ["handed n=5, s='a', note='x'"]], [USES, ["handed n=7, s='bc', note='y'"]]]);
    const answer = await values(root);
    // Timed once the command's modules are loaded: the first call also pays for loading them into the test's worker.
    const started = performance.now();
    await values(root);
    const took = performance.now() - started;

    const at = (line: number, guard: string, ...classes: string[]) => classes.map((kind) => ({ class: kind, tier: 1, line, guard }));
    expect(answer).toEqual([{
      file: CHARGE,
      name: 'charge',
      startLine: 1,
      stories: 2,
      params: [
        { name: 'n', handed: [{ class: 'num', cases: 2 }], unhanded: at(2, 'n > 0', '0', 'neg', 'NaN', 'undefined', 'null') },
        { name: 's', handed: [{ class: 'str', cases: 2 }], unhanded: at(3, 's as a condition', "''", 'undefined', 'null') },
        { name: 'note', handed: [{ class: 'str', cases: 2 }], unhanded: [] },
      ],
      states: {
        axes: [{ line: 2, guard: 'n > 0' }, { line: 3, guard: 's as a condition' }],
        reached: [{ outcomes: ['true', 'truthy'], cases: [charges, usesFee] }],
        missing: [
          { outcomes: ['false', 'truthy'], like: charges, but: [{ name: 'n', value: '0' }] },
          { outcomes: ['true', 'falsy'], like: charges, but: [{ name: 's', value: "''" }] },
          { outcomes: ['false', 'falsy'], like: charges, but: [{ name: 'n', value: '0' }, { name: 's', value: "''" }] },
        ],
        unreached: 3,
      },
    }]);
    expect(took).toBeLessThan(1000);

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain([
      'Values: what each case\'s story says the function was handed and its guarded calls returned, and what none did that a guard tells apart.',
      '  packages/a/src/charge.ts:1 charge, 2 stories',
      '    n: handed num ×2',
      '      not handed, sent where no handed value went at line 2 (n > 0): 0, neg, NaN, undefined, null',
      '    s: handed str ×2',
      '      not handed, sent where no handed value went at line 3 (s as a condition): \'\', undefined, null',
      '    note: handed str ×2',
      '    states, by n > 0 (line 2), s as a condition (line 3):',
      '      reached true, truthy: charges, uses fee',
      '      not reached false, truthy: like charges, but n=0',
      '      not reached true, falsy: like charges, but s=\'\'',
      '      not reached false, falsy: like charges, but n=0, s=\'\'',
    ].join('\n'));
  });

  it('lists a property a guard tests under its parameter, with the classes it held and those no case handed', async () => {
    const text = [
      'export function charge(o: object): boolean {',
      '  if (o.constructor === undefined) return true;',
      '  return false;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([
      [CHARGES, ['handed o=ref1 Object, o.constructor=ref2 function Object']],
      [USES, ['handed o=ref3 Array(0), o.constructor=ref4 function Array']],
    ]);

    expect(await values(root)).toMatchObject([{
      params: [
        { name: 'o', handed: [{ class: 'Array(0)', cases: 1 }, { class: 'Object', cases: 1 }], unhanded: [] },
        { name: 'o.constructor', handed: [{ class: 'function', cases: 2 }], unhanded: [{ class: 'undefined', tier: 1, line: 2, guard: 'o.constructor === undefined' }] },
      ],
    }]);
    // A path holds what its parameter holds, so its guards are no axis of their own among the states.
    expect((await values(root))[0]).not.toHaveProperty('states');
  });

  it('lists an element a guard tests under its parameter, as the note spells its path', async () => {
    const text = [
      'export function charge(key: unknown[]): boolean {',
      '  if (key[1]) return true;',
      '  return false;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([[CHARGES, ["handed key=ref1 Array(2), key[1]='a'"]]]);

    expect(await values(root)).toMatchObject([{
      params: [
        { name: 'key', handed: [{ class: 'Array(n)', cases: 1 }] },
        { name: 'key[1]', handed: [{ class: 'str', cases: 1 }], unhanded: ["''", 'undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 2, guard: 'key[1] as a condition' })) },
      ],
    }]);
  });

  it('reads a member of a path as a test that it holds neither undefined nor null, since reading one of either throws', async () => {
    const text = [
      'export function charge(o: object): boolean {',
      '  return !!o.constructor[MARK];',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([[CHARGES, ['handed o=ref1 Object, o.constructor=ref2 function Object']]]);

    expect(await values(root)).toMatchObject([{
      params: [
        { name: 'o', handed: [{ class: 'Object', cases: 1 }], unhanded: [] },
        { name: 'o.constructor', unhanded: ['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 2, guard: 'a member of o.constructor' })) },
      ],
    }]);
  });

  it('reads a path through the local that holds it', async () => {
    const text = [
      'export function charge(o: object): boolean {',
      '  const ctor = o.constructor;',
      '  if (ctor === undefined) return true;',
      '  return ctor.prototype === Object.prototype;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([[CHARGES, ['handed o=ref1 Object, o.constructor=ref2 function Object']]]);

    expect(await values(root)).toMatchObject([{
      params: [
        { name: 'o' },
        {
          name: 'o.constructor',
          unhanded: [
            { class: 'undefined', tier: 1, line: 3, guard: 'o.constructor === undefined' },
            { class: 'null', tier: 1, line: 4, guard: 'a member of o.constructor' },
          ],
        },
      ],
    }]);
  });

  it('says a path a guard tests was not noted, when only a getter held it in every case', async () => {
    const text = [
      'export function charge(o: object): boolean {',
      '  if (o.constructor === undefined) return true;',
      '  return false;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([[CHARGES, ['handed o=ref1 Object']]]);

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    o: handed Object ×1', '    o.constructor: no story noted it; 1 case noted o and not o.constructor, so no class is named as not handed'].join('\n'));
  });

  it('names no class at a path as not handed when a story that noted its object left the path unread', async () => {
    const text = [
      'export function charge(o: object): boolean {',
      '  if (o.constructor === undefined) return true;',
      '  return false;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([
      [CHARGES, ['handed o=ref1 Object, o.constructor=ref2 function Object']],
      [USES, ['handed o=ref3 proxy']],
    ]);

    expect(await values(root)).toMatchObject([{
      params: [{ name: 'o' }, { name: 'o.constructor', handed: [{ class: 'function', cases: 1 }], unhanded: [], unnoted: 1 }],
    }]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('    o.constructor: handed function ×1; 1 case noted o and not o.constructor, so no class is named as not handed');
  });

  it('names no class at an element as not handed when a story handed a string and did not read the element', async () => {
    const text = [
      'export function charge(key: string | string[]): boolean {',
      "  if (key[1] === 'a') return true;",
      '  return false;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    // The second story was written by a tap that read no path below a string, though `''[1]` is `undefined`.
    told.stories = new Map([
      [CHARGES, ["handed key=ref1 Array(2), key[1]='a'"]],
      [USES, ["handed key=''"]],
    ]);

    expect(await values(root)).toMatchObject([{
      params: [{ name: 'key' }, { name: 'key[1]', handed: [{ class: 'str', cases: 1 }], unhanded: [], unnoted: 1 }],
    }]);
  });

  it('names no more states none reached than its limit, nearest first, and counts the rest', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ["handed n=5, s='a', note='x'"]]]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge', '--limit', '1');
    expect(out).toContain([
      '      reached true, truthy: charges',
      '      not reached false, truthy: like charges, but n=0',
      '      and 2 more not reached; --limit widens it',
    ].join('\n'));
    const cut = await grow(root, '--file', CHARGE, '--function', 'charge', '--limit', '1', '--format', 'json');
    const [one] = (JSON.parse(cut.out) as { values: { states: { missing: unknown[]; unreached: number } }[] }).values;
    expect([one!.states.missing.length, one!.states.unreached]).toEqual([1, 3]);
  });

  it('names the moves one mounted component made between the states, with their cases, those no case made, and what is unread', async () => {
    const root = await charged();
    told.stories = new Map([
      [CHARGES, ["handed #1.1 n=5, s='a', note='x'", "handed #1.2 n=0, s='a', note='x'"]],
      [USES, ["handed #1.1 n=5, s='', note='y'", "handed n=5, s='', note='y'"]],
    ]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge', '--limit', '2');
    expect(out).toContain([
      '      moved from true, truthy to false, truthy: charges',
      '      no case moved from true, truthy to true, falsy',
      '      no case moved from false, truthy to true, truthy',
      '      and 3 more moves no case made; --limit widens it',
      '      moves of 1 call unread: no component instance is known for it',
    ].join('\n'));
    expect(await values(root)).toMatchObject([{
      states: { moves: { made: [{ from: ['true', 'truthy'], to: ['false', 'truthy'], cases: [charges] }], unmade: 5, unread: 1 } },
    }]);
  });

  it('says a move is unread, not that no case made it, where a render the story dropped may have made it', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ["handed #1.1 n=5, s='a', note='x'", "handed #1.3 n=0, s='a', note='x'"]]]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain([
      '      no case moved from false, truthy to true, truthy',
      '      1 more move unread: the stories do not show whether a case made it',
    ].join('\n'));
    expect(out).not.toContain('no case moved from true, truthy to false, truthy');
  });

  it('says the moves are unread where no call says which component instance it rendered', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ["handed n=5, s='a', note='x'", "handed n=0, s='a', note='x'"]]]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n      moves between them unread: no two of them are shown for a known component instance\n');
    expect(out).not.toContain('no case moved');
  });

  it('names each parameter as unread when no story reached the function, with the test files to record one from', async () => {
    const root = await charged();
    told.stories = new Map();

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n\npackages/a/src/charge.ts:1 charge: n, s, note unread: no story says what it was handed; run packages/a/src/pay.test.ts, packages/b/src/use.test.ts with VARIANCE_AUTHORITY_STORY=1 to record one\n');
    expect(out).not.toContain('Values:');
  });

  it('says why the guards were not read, and names no class unhanded, when the text the rows were cut from does not parse', async () => {
    const root = await charged(`${CHARGE_TEXT}}\n`);
    told.stories = new Map([[CHARGES, ['handed n=5']]]);

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n  packages/a/src/charge.ts:1 charge, 1 story\n    guards not read: it does not parse\n    n: handed num ×1\n\n');
  });

  it('says a generator\'s calls hand the story nothing, rather than how to record one', async () => {
    const root = await charged(CHARGE_TEXT.replace('function charge', 'function* charge').replace('return n;', 'yield n;'));
    told.stories = new Map();

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n\npackages/a/src/charge.ts:1 charge: a generator, whose calls the story tap hands nothing of\n');
  });

  it('says how many stories kept only part of what was recorded, since a class handed, a state reached or a move made in what they dropped is not listed', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ['handed n=5']]]);
    told.untaped = 3;
    try {
      const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
      expect(out).toContain('\n  packages/a/src/charge.ts:1 charge, 1 story\n    1 story kept only part of what was recorded: a class handed, a state reached or a move made in what it dropped is not listed\n');
    } finally {
      told.untaped = 0;
    }
  });

  it('counts a story that reached the function and lost every note it was handed there as kept only in part', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ['handed n=5']], [USES, []]]);
    told.unnoted = new Map([[USES, 1]]);
    try {
      const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
      expect(out).toContain('\n  packages/a/src/charge.ts:1 charge, 1 story\n    1 story kept only part of what was recorded: ');
    } finally {
      told.unnoted = new Map();
    }
  });

  it('counts a story whose note was cut at the tap\'s length as kept only in part', async () => {
    const root = await charged();
    const whole = `handed n=5, s='a', note='${'b'.repeat(300)}'`;
    told.stories = new Map([[CHARGES, [`${whole.slice(0, 239)}…`]]]);

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n  packages/a/src/charge.ts:1 charge, 1 story\n    1 story kept only part of what was recorded: ');
  });

  it('says nothing of an asked function of no parameter that no story reached, and names the rest in line order', async () => {
    const text = `${CHARGE_TEXT}export function one(): number {\n  return 1;\n}\n`;
    const root = await checkout({
      later: {
        pay: PAY,
        add: { [CHARGE]: text },
        suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('one', 7, 9, [0]), block('charge', 1, 6, [0, 1])] }] } },
      },
    });
    told.stories = new Map();

    const { out } = await grow(root, '--file', CHARGE, '--function', 'one', '--function', 'charge');
    expect(out).toContain('\n\npackages/a/src/charge.ts:1 charge: n, s, note unread: ');
    expect(out).not.toContain('charge.ts:7 one');
  });

  it('says the guards were not read when no text of the recorded file is held', async () => {
    const root = await checkout({
      later: {
        pay: PAY,
        // Something else is committed, so the record names `charge.ts` while no text of it is held.
        add: { 'packages/a/src/other.ts': 'export const other = 1;\n' },
        suites: { unit: { ...INDEX, modules: [...INDEX.modules, { file: CHARGE, blocks: [block('charge', 1, 6, [0, 1])] }] } },
      },
    });
    told.stories = new Map([[CHARGES, ['handed n=5']]]);

    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n  packages/a/src/charge.ts:1 charge, 1 story\n    guards not read: ');
  });
  it('lists a value a call returned that a guard tests under the call, with the classes it returned and those none did', async () => {
    const text = (call: string) => [
      'export async function charge(value: string): Promise<string | null> {',
      `  const parts = ${call};`,
      '  if (parts.length === 0) return null;',
      '  return value;',
      '}',
      '',
    ].join('\n');
    told.stories = new Map([
      [CHARGES, ["handed value='a b'", 'returned parts@3=ref1 Array(2)']],
      [USES, ["handed value='a'", 'returned parts@3=ref2 Array(1)']],
    ]);
    const returned = {
      name: 'parts',
      handed: [{ class: 'Array(1)', cases: 1 }, { class: 'Array(n)', cases: 1 }],
      unhanded: ['Array(0)', 'undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 3, guard: 'parts.length === 0' })),
    };

    expect(await values(await charged(text('split(value)')))).toMatchObject([{ params: [{ name: 'value' }, { ...returned, returned: 'split(value)' }] }]);
    // An awaited call is read as the value it settles to.
    expect(await values(await charged(text('await split(value)')))).toMatchObject([{ params: [{ name: 'value' }, { ...returned, returned: 'split(value)' }] }]);
    const { out } = await grow(await charged(text('split(value)')), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    parts = split(value): returned Array(1) ×1, Array(n) ×1', '      not returned, sent where no returned value went at line 3 (parts.length === 0): Array(0), undefined, null'].join('\n'));
  });

  it('says a value a call returned was not noted, when no story noted it', async () => {
    const text = ['export function charge(value: string): boolean {', '  const parts = split(value);', '  return parts.length > 1;', '}', ''].join('\n');
    told.stories = new Map([[CHARGES, ["handed value='a b'"]]]);

    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('    parts = split(value): no story noted it');
  });

  it('says a function of no parameter is unread, when no story noted the value a call returned into it', async () => {
    const text = ['export function charge(): boolean {', '  const parts = split();', '  return parts.length > 1;', '}', ''].join('\n');
    told.stories = new Map([[CHARGES, []]]);

    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(`${CHARGE}:1 charge: parts unread: no story says what it was handed;`);
  });

  it('lists what a call a guard tests with no local between returned, under the call, at the guard\'s line', async () => {
    const text = ['export function charge(fallback: string[]): string[] {', '  return read() ?? fallback;', '}', ''].join('\n');
    told.stories = new Map([
      [CHARGES, ['handed fallback=ref1 Array(1)', 'returned read@2=undefined']],
      [USES, ['handed fallback=ref2 Array(1)', 'returned read@2=ref3 Array(2)']],
    ]);

    expect(await values(await charged(text))).toMatchObject([{
      params: [
        { name: 'fallback', unhanded: [] },
        {
          name: 'read()',
          site: 'read@2',
          handed: [{ class: 'Array(n)', cases: 1 }, { class: 'undefined', cases: 1 }],
          unhanded: [{ class: 'null', tier: 2, line: 2, guard: 'read() ?? …', conflated: 'undefined' }],
        },
      ],
    }]);
    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    read(): returned Array(n) ×1, undefined ×1', '      not returned, read as the returned undefined at line 2 (read() ?? …): null'].join('\n'));
  });

  it('lists a local written more than once at the member read that reads it, with the nullish two first', async () => {
    const text = [
      'export function charge(start: object, keys: string[]): unknown {',
      '  let base = start;',
      '  for (const key of keys) base = step(base, key);',
      '  return base.x;',
      '}',
      '',
    ].join('\n');
    told.stories = new Map([
      [CHARGES, ['handed start=ref1 Object, keys=ref2 Array(1)', 'returned base@4=ref3 Object']],
      [USES, ['handed start=ref4 Object, keys=ref5 Array(0)', 'returned base@4=ref4 Object']],
    ]);

    expect(await values(await charged(text))).toMatchObject([{
      params: [
        { name: 'start', unhanded: [] },
        { name: 'keys', unhanded: [] },
        {
          name: 'base',
          site: 'base@4',
          handed: [{ class: 'Object', cases: 2 }],
          unhanded: ['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 4, guard: 'a member of base' })),
        },
      ],
    }]);
    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    base: held Object ×2', '      not held, sent where no held value went at line 4 (a member of base): undefined, null'].join('\n'));
  });

  it('reads a member read of a local a call returned as a guard of it, and of a parameter as none', async () => {
    const text = ['export function charge(a: { k: number }): number {', '  const o = read(a);', '  return o.k + a.k;', '}', ''].join('\n');
    told.stories = new Map([[CHARGES, ['handed a=ref1 Object', 'returned o@3=ref2 Object']]]);

    expect(await values(await charged(text))).toMatchObject([{
      params: [
        { name: 'a', handed: [{ class: 'Object', cases: 1 }], unhanded: [] },
        { name: 'o', returned: 'read(a)', site: 'o@3', unhanded: ['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 3, guard: 'a member of o' })) },
      ],
    }]);
  });
});
