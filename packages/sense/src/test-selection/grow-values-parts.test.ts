// compass: variance-authority.reach
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { claimsOf, partsOf, type ParameterTest, type UnneededParts } from './grow-values-parts.js';
import { regionGuards } from './region-effects.js';

/** The rows of the one function of `source`, whose cases handed each of `shown` as `kind`. */
function rows(source: string, ...shown: readonly string[]): readonly UnneededParts[] {
  const root = mkdtempSync(join(tmpdir(), 'va-parts-'));
  writeFileSync(join(root, 'kind.ts'), source);
  const read = regionGuards(root, new Map([['kind.ts', undefined]])).get('kind.ts')!;
  if ('unread' in read) throw new Error(read.unread);
  const own = read.find(({ parameters }) => parameters.includes('kind'))!;
  return partsOf(own.parameters, own.tests, shown.map((one, at) => ({ case: `case ${at}`, notes: [`handed kind=${one}`, 'returned true'] })));
}

/** A string that starts with `start`, as a note cuts it short. */
const clipped = (start: string): string => `'${start.padEnd(39, 'a')}…'`;

const fn = (body: string): string => `export function read(kind) {\n  ${body}\n}\n`;

describe('the parts of a test no handed value needed', () => {
  it('names the one value behind every yes of a prefix, until a second value says yes', () => {
    const source = fn('return kind.startsWith("text/");');
    expect(rows(source, "'text/plain'", "'text/plain'", "'image/png'")).toEqual([
      { kind: 'test', name: 'kind', line: 2, spelled: 'kind.startsWith("text/")', unneeded: [], computed: [], computedAreParts: false, secondYes: "'text/x'", unreadable: 0 },
    ]);
    expect(rows(source, "'text/plain'", "'text/html'")).toEqual([]);
  });

  it.each([
    ['kind.endsWith(".ts")', "'a.ts'", "'x.ts'"],
    ['kind.includes("+")', "'a+b'", "'x+x'"],
    ['/^v[0-9]$/.test(kind)', "'v7'", "'v0'"],
  ])('computes a second yes of %s', (test, handed, second) => {
    expect(rows(fn(`return ${test};`), handed)).toMatchObject([{ spelled: test, secondYes: second }]);
  });

  it('says nothing of a prefix that never said yes', () => {
    expect(rows(fn('return kind.startsWith("text/");'), "'image/png'")).toEqual([]);
  });

  it('names an optional piece of a pattern, until a value goes through it', () => {
    const source = fn('return /^application\\/(?:[a-z]+\\+)?json$/.test(kind);');
    expect(rows(source, "'application/json'")).toEqual([
      { kind: 'test', name: 'kind', line: 2, spelled: '/^application\\/(?:[a-z]+\\+)?json$/.test(kind)', unneeded: ['(?:[a-z]+\\+)?'], computed: ["'application/a+json'"], computedAreParts: false, unreadable: 0 },
    ]);
    expect(rows(source, "'application/json'", "'application/problem+json'")).toEqual([]);
  });

  it('leaves out a piece of a pattern an earlier step makes unreachable', () => {
    expect(rows(fn('return /^json(?:;.+)?$/.test(kind.split(";").shift());'), "'json;a'", "'json'", "'xml'")).toEqual([]);
  });

  it('names a step several tests read through once, on its own line, and a step one test reads through with that test', () => {
    const source = fn('const type = kind.split(";").shift();\n  if (type === "json") return 1;\n  return type === "text" ? 2 : 3;');
    expect(rows(source, "'json'", "'text'")).toEqual([
      { kind: 'step', name: 'kind', line: 2, spelled: '.split(";").shift()', unneeded: ['.split(";").shift()'], computed: ["'json;x'"], computedAreParts: false, unreadable: 0 },
    ]);
    expect(rows(source, "'json;a'", "'text'")).toEqual([]);
    expect(rows(fn('return kind.trim() === "json";'), "'json'")).toMatchObject([{ spelled: 'kind.trim() === "json"', unneeded: ['.trim()'], computed: ["' json '"] }]);
  });

  it('counts a value the note cuts short, holds as a reference or leaves out as unreadable, and asks the others', () => {
    const source = fn('return ["a", "b"].includes(kind);');
    expect(rows(source, 'ref1 Object')).toEqual([]);
    expect(rows(source, clipped('a'), 'ref1 Object', "'a'")).toEqual([
      { kind: 'test', name: 'kind', line: 2, spelled: '["a", "b"].includes(kind)', unneeded: ["'b'"], computed: ["'b'"], computedAreParts: true, unreadable: 2 },
    ]);
  });

  it('says nothing of a prefix a value cut short may be a second yes of', () => {
    const source = fn('return kind.startsWith("https://");');
    expect(rows(source, "'https://a'", clipped('https://b'))).toEqual([]);
    expect(rows(source, "'https://a'", clipped('http://b'))).toMatchObject([{ secondYes: "'https://x'", unreadable: 1 }]);
    expect(rows(fn(`return kind.startsWith("https://${'a'.repeat(40)}");`), `'https://${'a'.repeat(41)}'`, clipped('https://'))).toEqual([]);
    for (const test of ['kind.endsWith(".ts")', '/[.]ts$/.test(kind)', 'kind.includes(".ts")']) expect(rows(fn(`return ${test};`), "'a.ts'", clipped('b'))).toEqual([]);
  });

  it('says nothing of a member, a piece or a step a value cut short may need', () => {
    const long = `multipart/${'a'.repeat(40)}`;
    expect(rows(fn(`return ["a", "${long}"].includes(kind);`), "'a'", clipped('multipart/'))).toEqual([]);
    expect(rows(fn('return /^a(?:b)?/.test(kind);'), "'a'", clipped('ab'))).toEqual([]);
    expect(rows(fn('return kind.trim() === "a";'), "'a'", clipped(' '.repeat(39)))).toEqual([]);
    expect(rows(fn('return ["a", "form"].includes(kind.split(";").shift());'), "'a'", clipped('form; b'))).toEqual([]);
  });

  it('asks a value cut short what its start settles', () => {
    expect(rows(fn('return ["a", "form"].includes(kind.split(";").shift());'), "'a;'", clipped('text; b'))).toMatchObject([{ unneeded: ["'form'"], unreadable: 1 }]);
    expect(rows(fn('return ["A", "B"].includes(kind.toUpperCase());'), "'a'", clipped('a'))).toMatchObject([{ unneeded: ["'B'"], unreadable: 1 }]);
    expect(rows(fn('return (kind || "a").trim() === "a";'), "'a'", clipped('b'))).toMatchObject([{ unneeded: ['.trim()'], unreadable: 1 }]);
  });

  it('counts a string whose spelling merges a line break and backslash text as unreadable', () => {
    expect(rows(fn('return ["a", "b"].includes(kind);'), "'C:\\new\\app'", "'a'")).toMatchObject([{ unneeded: ["'b'"], unreadable: 1 }]);
  });

  it('counts a member path the note leaves out, but not one below a value that holds none', () => {
    const source = fn('return ["a", "b"].includes(kind.type);');
    expect(rows(source, "ref1 Object, kind.type='a'", 'undefined', 'null')).toMatchObject([{ name: 'kind.type', unneeded: ["'b'"], unreadable: 0 }]);
    expect(rows(source, "ref1 Object, kind.type='a'", 'ref2 Object')).toMatchObject([{ unreadable: 1 }]);
  });

  it('says nothing of a step whose value is also read outside the tests', () => {
    expect(rows(fn('const own = kind.trim();\n  if (own === "json") return 1;\n  return own;'), "'json'")).toEqual([]);
  });

  it('spells a computed string as source would, and a step over several lines on one', () => {
    expect(rows(fn('return ["a", "it\'s\\n\\u0007"].includes(kind);'), "'a'")).toMatchObject([{ unneeded: ["'it\\'s\\n\\u0007'"] }]);
    expect(rows(fn('return kind\n    .split(";")\n    .shift() === "json";'), "'json'")).toMatchObject([{ unneeded: ['.split(";") .shift()'] }]);
  });

  it('leaves out a pattern the engine cannot build, and each step it reads through', () => {
    const step = { op: 'trim', spelled: '.trim()', line: 2, column: 4, elsewhere: false };
    const handed = [{ case: 'case', notes: ["handed kind='a'"] }];
    const equals: ParameterTest = { name: 'kind', steps: [step], kind: 'equals', spelled: 'own === "a"', line: 3, literal: '"a"' };
    const broken: ParameterTest = { name: 'kind', steps: [step], kind: 'matches', spelled: '/(/.test(own)', line: 4, pattern: { source: '(', flags: '', parts: [] } };
    expect(partsOf(['kind'], [equals], handed)).toMatchObject([{ unneeded: ['.trim()'] }]);
    expect(partsOf(['kind'], [equals, broken], handed)).toEqual([]);
  });

  it('tells a step that throws on a handed value from the test without it', () => {
    expect(rows(fn('return kind.trim() === "json";'), 'undefined', "'json'")).toEqual([]);
  });

  it('asks a test that throws on a handed value of the others', () => {
    expect(rows(fn('return kind.startsWith("text/");'), 'undefined', "'text/plain'")).toMatchObject([{ secondYes: "'text/x'" }]);
  });

  it.each([
    ['(kind || "a").startsWith("a")', "''"],
    ['(kind ?? "a").startsWith("a")', 'undefined'],
  ])('reads %s through the default before it', (test, handed) => {
    expect(rows(fn(`return ${test};`), handed)).toMatchObject([{ spelled: test, secondYes: "'ax'" }]);
  });

  it.each([
    ['trimStart', "'json '", "' json'"],
    ['trimEnd', "' json'", "'json '"],
  ])('names .%s() by the side it trims, not by the other', (step, other, trimmed) => {
    const source = fn(`return kind.${step}() === "json";`);
    expect(rows(source, "'json'", other)).toMatchObject([{ unneeded: [`.${step}()`], computed: [trimmed] }]);
    expect(rows(source, "'json'", trimmed)).toEqual([]);
  });

  it('spells a listed member that is not a string as source would', () => {
    expect(rows(fn('return [1, 2, null].includes(kind);'), '1')).toMatchObject([{ unneeded: ['2', 'null'], computed: ['2', 'null'] }]);
  });

  it('says nothing of the pieces of a pattern no value has matched', () => {
    const source = fn('return /^a(?:b)?$/.test(kind);');
    expect(rows(source, "'x'")).toEqual([]);
    expect(rows(source, "'x'", "'a'")).toMatchObject([{ unneeded: ['(?:b)?'] }]);
  });

  it('asks a pattern nothing of a string longer than its ways were counted for', () => {
    const long = 'a'.repeat(41);
    expect(rows(fn(`return /^a+b?$/.test(kind || "${long.slice(1)}");`), "''")).toMatchObject([{ unneeded: ['b?'] }]);
    expect(rows(fn(`return /^a+b?$/.test(kind || "${long}");`), "''")).toEqual([]);
    expect(rows(fn(`return /^a+$/.test(kind || "${long}");`), "''", "'a'")).toEqual([]);
    // Nor is a string it was not asked of an input that tells a step.
    const shared = fn(`const own = kind.trim();\n  return own === "${long}" || /^b+$/.test(own);`);
    expect(rows(shared, "'b'")).toMatchObject([{ kind: 'step', computed: [`' ${long} '`] }]);
  });

  it('says nothing of a second yes to a pattern it has no sample of', () => {
    expect(rows(fn('return /^a\\Bb$/.test(kind);'), "'ab'")).toEqual([]);
  });

  it('names the outermost of two pieces that stand inside one another', () => {
    const source = fn('return /^a(?:b(?:c)?)?$/.test(kind);');
    expect(rows(source, "'a'")).toMatchObject([{ unneeded: ['(?:b(?:c)?)?'] }]);
    expect(rows(source, "'a'", "'ab'")).toMatchObject([{ unneeded: ['(?:c)?'], computed: ["'abc'"] }]);
  });
});

describe('what a row says', () => {
  const row: UnneededParts = { kind: 'test', name: 'kind', line: 2, spelled: 'KINDS.has(kind)', unneeded: [], computed: [], computedAreParts: false, unreadable: 0 };

  it('names the parts of a test, and the inputs apart from them only where they differ', () => {
    expect(claimsOf({ ...row, unneeded: ["'a'", "'b'"], computed: ["'a'", "'b'"], computedAreParts: true })).toEqual({
      where: 'line 2, KINDS.has(kind)',
      claims: [{ said: 'no noted value needs ', names: ["'a'", "'b'"] }, { said: 'computed, would answer differently without: ', names: ['the same'] }],
    });
    expect(claimsOf({ ...row, unneeded: ['(?:b)?'], computed: ["'ab'"], unreadable: 1 }).claims).toEqual([
      { said: 'no noted value needs ', names: ['(?:b)?'] },
      { said: 'computed, would answer differently without: ', names: ["'ab'"] },
      { said: '1 noted value not read whole', names: [] },
    ]);
  });

  it('names the parameter of a shared step, and the second yes of a test every yes of which was one value', () => {
    expect(claimsOf({ ...row, kind: 'step', spelled: '.trim()', unneeded: ['.trim()'], computed: ["' a'"], unreadable: 2 })).toEqual({
      where: 'line 2, .trim() of kind',
      claims: [{ said: 'no noted value needs it; computed, would answer differently without it: ', names: ["' a'"] }, { said: '2 noted values not read whole', names: [] }],
    });
    expect(claimsOf({ ...row, secondYes: "'text/x'" }).claims).toEqual([
      { said: 'every yes came from one value, so no case tells the test from === that value; computed second yes: ', names: ["'text/x'"] },
    ]);
  });
});
