// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import { INDEX, PAY, block } from './grow.fixture.js';
import { CHARGE, told } from './grow-values-route.fixture.js';
import { CHARGES, CHARGE_TEXT, USES, charged, charges, checkout, grow, usesFee, values } from './grow-values.fixture.js';

vi.mock('@variance-authority/sense/story', async (importActual) => {
  const { listStories, readHanded } = await import('./grow-values-route.fixture.js');
  return { ...(await importActual<typeof import('@variance-authority/sense/story')>()), listStories, readHanded };
});

/** Each class's fast-check arbitrary, as the answer spells it: `0` is the value `n > 0` compares with, so its constant. */
const ARBITRARY: Readonly<Record<string, string>> = {
  0: 'fc.constant(0)', neg: 'fc.double({ max: -Number.MIN_VALUE, noNaN: true })', num: 'fc.double({ min: Number.MIN_VALUE, noNaN: true })',
  NaN: 'fc.constant(Number.NaN)', "''": "fc.constant('')", str: 'fc.string({ unit: fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code)), minLength: 1 })', undefined: 'fc.constant(undefined)', null: 'fc.constant(null)',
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

    const at = (line: number, guard: string, ...classes: string[]) => classes.map((kind) => ({ class: kind, tier: 1, line, guard, arbitrary: ARBITRARY[kind] }));
    expect(answer).toEqual([{
      file: CHARGE,
      name: 'charge',
      startLine: 1,
      stories: 2,
      params: [
        { name: 'n', handed: [{ class: 'num', cases: 2, arbitrary: ARBITRARY.num }], unhanded: at(2, 'n > 0', '0', 'neg', 'NaN', 'undefined', 'null') },
        { name: 's', handed: [{ class: 'str', cases: 2, arbitrary: ARBITRARY.str }], unhanded: at(3, 's as a condition', "''", 'undefined', 'null') },
        { name: 'note', handed: [{ class: 'str', cases: 2, arbitrary: ARBITRARY.str }], unhanded: [] },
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
      '      not handed, sent where no handed value went at line 2 (n > 0): 0 = fc.constant(0); neg = fc.double({ max: -Number.MIN_VALUE, noNaN: true }); NaN = fc.constant(Number.NaN); undefined = fc.constant(undefined); null = fc.constant(null)',
      '    s: handed str ×2',
      '      not handed, sent where no handed value went at line 3 (s as a condition): \'\' = fc.constant(\'\'); undefined = fc.constant(undefined); null = fc.constant(null)',
      '    note: handed str ×2',
      '    states, by n > 0 (line 2), s as a condition (line 3):',
      '      reached true, truthy: charges, uses fee',
      '      not reached false, truthy: like charges, but n=0',
      '      not reached true, falsy: like charges, but s=\'\'',
      '      not reached false, falsy: like charges, but n=0, s=\'\'',
    ].join('\n'));
  });

  it('names NaN as unordered where a guard orders a number and NaN goes the way a handed number went', async () => {
    const root = await charged(CHARGE_TEXT.replace('n > 0', 'n <= 0'));
    told.stories = new Map([[CHARGES, ["handed n=5, s='a', note='x'"]], [USES, ["handed n=-1, s='bc', note='y'"]]]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    n: handed neg ×1, num ×1', `      not handed, unordered at line 2 (n <= 0): NaN = ${ARBITRARY.NaN}`, '    s: handed str ×2'].join('\n'));
    expect(await values(root)).toMatchObject([{ params: [{ name: 'n', unhanded: [{ class: 'NaN', tier: 1, line: 2, unordered: true, arbitrary: ARBITRARY.NaN }] }, { name: 's' }, { name: 'note' }] }]);
  });

  it('names the empty length where a nested function orders a parameter\'s length against a computed bound', async () => {
    // remeda `zip`'s lazy path at 6d956a96 (zip.ts:79-86): the fix that followed handed `second` an empty array.
    const text = [
      'export function charge(second: number[]) {',
      '  return (value: number, index: number) => ({',
      '    done: index >= second.length - 1,',
      '    next: [value, second[index]],',
      '  });',
      '}',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([[CHARGES, ['handed second=ref1 Array(3)']], [USES, ['handed second=ref2 Array(2)']]]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    second: handed Array(n) ×2', '      not handed, empty at line 3 (second.length - 1 <= index): Array(0)'].join('\n'));
    expect(await values(root)).toMatchObject([{ params: [{ name: 'second', unhanded: [{ class: 'Array(0)', tier: 1, line: 3, guard: 'second.length - 1 <= index', empty: true }] }] }]);
    // Its bound varies by case, so it sends no call a way the notes show: it is no axis of a state.
    expect(out).not.toContain('states, by');
  });

  it('lists first the classes of a value its cases handed in more kinds, then by tier and line, whatever the parameters\' order', async () => {
    const text = [
      'export function charge(count: number, value: string | undefined): string {',
      '  if (count > 0) return \'\';',
      '  return value || \'x\';',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([[CHARGES, ["handed count=5, value='a'"]], [USES, ['handed count=7, value=undefined']]]);

    // `value` held a string and a nullish value, two kinds; `count` only numbers, one.
    expect(await values(root)).toMatchObject([{
      params: [
        { name: 'value', unhanded: [{ class: "''", tier: 2, line: 3 }] },
        { name: 'count', unhanded: ['0', 'neg', 'NaN', 'undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 2 })) },
      ],
    }]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain([
      '    value: handed str ×1, undefined ×1',
      '      not handed, read as the handed undefined at line 3 (value as a condition): \'\' = fc.constant(\'\')',
      '    count: handed num ×2',
      '      not handed, sent where no handed value went at line 2 (count > 0): 0 = fc.constant(0); neg = fc.double({ max: -Number.MIN_VALUE, noNaN: true }); '
        + 'NaN = fc.constant(Number.NaN); undefined = fc.constant(undefined); null = fc.constant(null)',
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
    // An object handed again may hold another state below it, so a path's guard is an axis of the states.
    expect((await values(root))[0]).toMatchObject({ states: { axes: [{ line: 2, guard: 'o.constructor === undefined' }], reached: [{ outcomes: ['false'] }] } });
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
      '      moves of 1 call unread: no component instance, nor object a guard reads below, is known for it',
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

  it('names the moves one object made across the plain calls it was handed to, where a guard reads a path below it', async () => {
    const text = [
      'export function charge(store: { status: string }): boolean {',
      "  if (store.status === 'loading') return true;",
      '  return false;',
      '}',
      '',
      '',
    ].join('\n');
    const root = await charged(text);
    told.stories = new Map([
      [CHARGES, ["handed store=ref1 Object, store.status='loading'", "handed store=ref1 Object, store.status='failed'"]],
      [USES, ["handed store=ref2 Object, store.status='loading'"]],
    ]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['      moved from true to false: charges', '      no case moved from false to true'].join('\n'));
  });

  it('says the moves are unread where no call says which component instance it rendered', async () => {
    const root = await charged();
    told.stories = new Map([[CHARGES, ["handed n=5, s='a', note='x'", "handed n=0, s='a', note='x'"]]]);
    const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('\n      moves between them unread: no two of them are shown for a known component instance or object\n');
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

  it('names a member read with a fallback that no handed value has, in both answers, and not once an object is handed', async () => {
    const root = await charged("export function charge(request: Request | string): string {\n  return (request as Request)?.method || 'GET';\n}\n\n\n\n");
    const row = "not handed, sent where no handed value went at line 2 (request.method || …): a value with .method\n";
    told.stories = new Map([[CHARGES, ["handed request='/a'"]]]);
    expect((await grow(root, '--file', CHARGE, '--function', 'charge')).out).toContain(`      ${row}`);
    expect((await grow(root, '--file', CHARGE)).out).toContain(`    request: ${row}`);

    told.stories = new Map([[CHARGES, ["handed request='/a'"]], [USES, ['handed request=ref1 Request']]]);
    expect((await grow(root, '--file', CHARGE, '--function', 'charge')).out).not.toContain('a value with');
  });
});
