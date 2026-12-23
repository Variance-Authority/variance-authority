// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import { CHARGE, told } from './grow-values-route.fixture.js';
import { CHARGES, USES, charged, grow, values } from './grow-values.fixture.js';

vi.mock('@variance-authority/sense/story', async (importActual) => {
  const { listStories, readHanded } = await import('./grow-values-route.fixture.js');
  return { ...(await importActual<typeof import('@variance-authority/sense/story')>()), listStories, readHanded };
});

describe('variance grow --function, on what a guard read that no parameter holds', () => {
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
      [CHARGES, ["handed value='a b'", 'returned parts@3:7=ref1 Array(2)']],
      [USES, ["handed value='a'", 'returned parts@3:7=ref2 Array(1)']],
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
    expect(out).toContain(['    parts = split(value): returned Array(1) ×1, Array(n) ×1', '      not returned, sent where no returned value went at line 3 (parts.length === 0): Array(0) = fc.array(fc.anything(), { maxLength: 0 }); undefined = fc.constant(undefined); null = fc.constant(null)'].join('\n'));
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
      [CHARGES, ['handed fallback=ref1 Array(1)', 'returned read@2:10=undefined']],
      [USES, ['handed fallback=ref2 Array(1)', 'returned read@2:10=ref3 Array(2)']],
    ]);

    expect(await values(await charged(text))).toMatchObject([{
      params: [
        { name: 'fallback', unhanded: [] },
        {
          name: 'read()',
          site: 'read@2:10',
          handed: [{ class: 'Array(n)', cases: 1 }, { class: 'undefined', cases: 1 }],
          // `null` goes where the returned `undefined` went.
          unhanded: [],
        },
      ],
    }]);
    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('    read(): returned Array(n) ×1, undefined ×1');
    expect(out).not.toContain('not returned');
  });

  it('names a class once for a local two guards read, at the first, and at the later one alone where a case held it at the first', async () => {
    const text = ['export function charge(start: object): unknown {', '  let base = start;', '  if (base.x) base = step(base);', '  return base.y;', '}', ''].join('\n');
    const root = await charged(text);
    const missing = async (first: string): Promise<string[]> => {
      told.stories = new Map([[CHARGES, ['handed start=ref1 Object', `returned base@3:7=${first}`, 'returned base@4:10=ref3 Object']], [USES, ['handed start=ref2 Object', 'returned base@3:7=ref2 Object', 'returned base@4:10=ref2 Object']]]);
      const { out } = await grow(root, '--file', CHARGE, '--function', 'charge');
      return out.split('\n').filter((line) => line.includes('not held'));
    };
    const nullish = 'undefined = fc.constant(undefined); null = fc.constant(null)';
    expect(await missing('ref1 Object')).toEqual([`      not held, sent where no held value went at line 3 (a member of base): ${nullish}`]);
    expect(await missing('null')).toEqual([`      not held, sent where no held value went at line 4 (a member of base): ${nullish}`]);
    // The area form names it as often.
    const { out } = await grow(root, '--file', CHARGE);
    expect(out.match(/null = fc\.constant\(null\)/g)).toHaveLength(1);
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
      [CHARGES, ['handed start=ref1 Object, keys=ref2 Array(1)', 'returned base@4:10=ref3 Object']],
      [USES, ['handed start=ref4 Object, keys=ref5 Array(0)', 'returned base@4:10=ref4 Object']],
    ]);

    expect(await values(await charged(text))).toMatchObject([{
      params: [
        { name: 'start', unhanded: [] },
        { name: 'keys', unhanded: [] },
        {
          name: 'base',
          site: 'base@4:10',
          binding: 'base@2:7',
          handed: [{ class: 'Object', cases: 2 }],
          unhanded: ['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 4, guard: 'a member of base' })),
        },
      ],
    }]);
    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(['    base: held Object ×2', '      not held, sent where no held value went at line 4 (a member of base): undefined = fc.constant(undefined); null = fc.constant(null)'].join('\n'));
  });

  it.each([
    // recharts `calculateWordsByLines` at f4efe44c (Text.tsx:388): the fix that followed tested an empty `originalResult`.
    ['a call returned into it', '  const lines = split(words);', 'lines = split(words): returned', 'returned'],
    ['it holds', '  let lines = words;\n  lines = lines.filter(Boolean);', 'lines: held', 'held'],
  ])('names the empty length where a local %s orders its length against a computed bound', async (_, declared, said, verb) => {
    const text = [
      'export function charge(words: string[], { maxLines }: { maxLines: number }): boolean {',
      declared,
      '  return lines.length > maxLines || longest(lines) > 10;',
      '}',
      '',
    ].join('\n');
    const line = declared.split('\n').length + 2;
    told.stories = new Map([
      [CHARGES, ['handed words=ref1 Array(3), maxLines=2', `returned lines@${line}:10=ref2 Array(1)`]],
      [USES, ['handed words=ref3 Array(4), maxLines=3', `returned lines@${line}:10=ref4 Array(3)`]],
    ]);

    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(`    ${said} Array(1) ×1, Array(n) ×1\n`);
    expect(out).toContain(`      not ${verb}, empty at line ${line} (lines.length > maxLines): Array(0) = fc.array(fc.anything(), { maxLength: 0 })\n`);
    // The member read there still tells the nullish two apart.
    expect(out).toContain(`      not ${verb}, sent where no ${verb} value went at line ${line} (a member of lines): undefined = fc.constant(undefined); null = fc.constant(null)\n`);
  });

  it('reads a member read of a local a call returned as a guard of it, and of a parameter as none', async () => {
    const text = ['export function charge(a: { k: number }): number {', '  const o = read(a);', '  return o.k + a.k;', '}', ''].join('\n');
    told.stories = new Map([[CHARGES, ['handed a=ref1 Object', 'returned o@3:10=ref2 Object']]]);

    expect(await values(await charged(text))).toMatchObject([{
      params: [
        { name: 'a', handed: [{ class: 'Object', cases: 1 }], unhanded: [] },
        { name: 'o', returned: 'read(a)', site: 'o@3:10', unhanded: ['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 3, guard: 'a member of o' })) },
      ],
    }]);
  });
});
