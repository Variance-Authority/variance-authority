// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import { told } from './grow-values-route.fixture.js';
import { CHARGES, USES, charged, grow } from './grow-values.fixture.js';

vi.mock('@variance-authority/sense/story', async (importActual) => {
  const { listStories, readHanded } = await import('./grow-values-route.fixture.js');
  return { ...(await importActual<typeof import('@variance-authority/sense/story')>()), listStories, readHanded };
});

const TEXT = [
  'export function charge(method: string, type: string): number {',
  '  if (new Set(["PUT", "POST"]).has(method.toUpperCase())) return 1;',
  '  const kind = type.split(";").shift()!;',
  '  if (kind === "json") return 2;',
  '  return kind.startsWith("text/") ? 3 : 4;',
  '}',
  '',
].join('\n');

const answered = async (...notes: readonly (readonly [string, string])[]): Promise<string> => {
  const root = await charged(TEXT);
  told.stories = new Map(notes.map(([test, note]) => [test, [note]]));
  return (await grow(root, '--file', 'packages/a/src/charge.ts', '--function', 'charge')).out;
};

describe('variance grow --function, on the parts of a test no noted value needed', () => {
  it('has a line for each test after the parameters, with inputs labelled as computed', async () => {
    const out = await answered([CHARGES, "handed method='POST', type='text/secret'"], [USES, `handed method='GET', type='${'a'.repeat(39)}…'`]);
    const lines = out.split('\n');
    const first = lines.findIndex((line) => line.startsWith('    line 2, '));
    expect(lines.slice(first, first + 3)).toEqual([
      '    line 2, new Set(["PUT", "POST"]).has(method.toUpperCase()): no noted value needs \'PUT\', .toUpperCase(); computed, would answer differently without: \'PUT\', \'put\'',
      '    line 3, .split(";").shift() of type: no noted value needs it; computed, would answer differently without it: \'json;x\'; 1 noted value not read whole',
      '    line 5, kind.startsWith("text/"): every yes came from one value, so no case tells the test from === that value; computed second yes: \'text/x\'; 1 noted value not read whole',
    ]);
    expect(lines[first - 1]).toMatch(/^ {4,6}\S/);
    expect(out).not.toContain('secret');
  });

  it.each([
    ['includes("aaa")', [
      '    line 2, kind.toLowerCase().includes("aaa"): no noted value needs .toLowerCase(); computed, would answer differently without: \'AAA\'; 1 noted value not read whole',
    ]],
    ['startsWith("aaa")', [
      '    line 2, kind.toLowerCase().startsWith("aaa"): no noted value needs .toLowerCase(); computed, would answer differently without: \'AAA\'; 1 noted value not read whole',
    ]],
    ['includes("json")', []],
    ['endsWith("a.js")', []],
  ])('answers %s from the start of a value the record cut short, and says nothing where what follows could decide it', async (test, rows) => {
    const root = await charged(`export function charge(kind: string): boolean {\n  return kind.toLowerCase().${test};\n}\n\n\n`);
    told.stories = new Map([[CHARGES, [`handed kind='${'a'.repeat(39)}…'`]]]);
    const { out } = await grow(root, '--file', 'packages/a/src/charge.ts', '--function', 'charge');
    expect(out.split('\n').filter((line) => line.startsWith('    line 2, '))).toEqual(rows);
  });

  it('names no more than six members of a list, and counts the rest', async () => {
    const root = await charged('export function charge(kind: string): boolean {\n  return ["a", "b", "c", "d", "e", "f", "g", "h", "i"].includes(kind);\n}\n\n\n');
    told.stories = new Map([[CHARGES, ["handed kind='a'"]]]);
    expect((await grow(root, '--file', 'packages/a/src/charge.ts', '--function', 'charge')).out)
      .toContain(`.includes(kind): no noted value needs 'b', 'c', 'd', 'e', 'f', 'g' and 2 more; computed, would answer differently without: the same\n`);
  });

  it('says the same of computed inputs only where every one is its part, those past the sixth too', async () => {
    const root = await charged('export function charge(kind: string): boolean {\n  return ["a", "b", "c", "d", "e", "f", "g", "h"].includes(kind.toLowerCase());\n}\n\n\n');
    told.stories = new Map([[CHARGES, ["handed kind='a'"]]]);
    expect((await grow(root, '--file', 'packages/a/src/charge.ts', '--function', 'charge')).out)
      .toContain("needs 'b', 'c', 'd', 'e', 'f', 'g' and 2 more; computed, would answer differently without: 'b', 'c', 'd', 'e', 'f', 'g' and 2 more\n");
  });

  it('has none where the noted values needed every part', async () => {
    const out = await answered([CHARGES, "handed method='post', type='json;a'"], [USES, "handed method='PUT', type='text/a'"]);
    expect(out).toContain('charge, 2 stories');
    expect(out).toMatch(/line 5, kind\.startsWith/);
    expect(out).not.toMatch(/^ {4}line [234],/m);
  });
});
