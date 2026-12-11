// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import { CHARGE, told } from './grow-values-route.fixture.js';
import { CHARGES, USES, charged, grow, values } from './grow-values.fixture.js';

vi.mock('@variance-authority/sense/story', async (importActual) => {
  const { listStories, readRoute } = await import('./grow-values-route.fixture.js');
  return { ...(await importActual<typeof import('@variance-authority/sense/story')>()), listStories, readRoute };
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

  it('lists a local its guards read alike on several lines in one row, with its lines', async () => {
    const text = [
      'export function charge(start: object, keys: string[]): unknown {',
      '  let base = start;',
      '  for (const key of keys) base = step(base, key);',
      '  if (base.y) return base.x;',
      '  return base.z;',
      '}',
      '',
    ].join('\n');
    told.stories = new Map([
      [CHARGES, ['handed start=ref1 Object, keys=ref2 Array(1)', 'returned base@4=ref3 Object', 'returned base@5=ref3 Object']],
      [USES, ['handed start=ref4 Object, keys=ref5 Array(0)', 'returned base@4=ref4 Object', 'returned base@5=ref4 Object']],
    ]);

    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain(
      [
        '    base, at lines 4, 5: held Object ×2',
        '      not held, sent where no held value went at line 4 (a member of base): undefined, null',
        '      not held, sent where no held value went at line 5 (a member of base): undefined, null',
      ].join('\n'),
    );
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
