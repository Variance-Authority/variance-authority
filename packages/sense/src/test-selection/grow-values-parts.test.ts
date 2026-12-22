// compass: variance-authority.reach
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { partsOf, type UnneededParts } from './grow-values-parts.js';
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

const fn = (body: string): string => `export function read(kind) {\n  ${body}\n}\n`;

describe('the parts of a test no handed value needed', () => {
  it('names the one value behind every yes of a prefix, until a second value says yes', () => {
    const source = fn('return kind.startsWith("text/");');
    expect(rows(source, "'text/plain'", "'text/plain'", "'image/png'")).toEqual([
      { name: 'kind', line: 2, spelled: 'kind.startsWith("text/")', unneeded: [], computed: [], secondYes: "'text/x'", unreadable: 0 },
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

  it('names an optional group of a pattern, until a value goes through it', () => {
    const source = fn('return /^application\\/(?:[a-z]+\\+)?json$/.test(kind);');
    expect(rows(source, "'application/json'")).toEqual([
      { name: 'kind', line: 2, spelled: '/^application\\/(?:[a-z]+\\+)?json$/.test(kind)', unneeded: ['(?:[a-z]+\\+)?'], computed: ["'application/a+json'"], unreadable: 0 },
    ]);
    expect(rows(source, "'application/json'", "'application/problem+json'")).toEqual([]);
  });

  it('leaves out a piece of a pattern an earlier step makes unreachable', () => {
    expect(rows(fn('return /^json(?:;.+)?$/.test(kind.split(";").shift());'), "'json;a'", "'json'", "'xml'")).toEqual([]);
  });

  it('names a step several tests read through once, on its own line, and a step one test reads through with that test', () => {
    const source = fn('const type = kind.split(";").shift();\n  if (type === "json") return 1;\n  return type === "text" ? 2 : 3;');
    expect(rows(source, "'json'", "'text'")).toEqual([
      { name: 'kind', line: 2, spelled: '.split(";").shift()', unneeded: ['.split(";").shift()'], computed: ["'json;x'"], unreadable: 0 },
    ]);
    expect(rows(source, "'json;a'", "'text'")).toEqual([]);
    expect(rows(fn('return kind.trim() === "json";'), "'json'")).toMatchObject([{ spelled: 'kind.trim() === "json"', unneeded: ['.trim()'], computed: ["' json '"] }]);
  });

  it('counts a value the note cuts short, holds as a reference or leaves out as unreadable, and asks the others', () => {
    const source = fn('return ["a", "b"].includes(kind);');
    const clipped = `'${'a'.repeat(39)}…'`;
    expect(rows(source, clipped, 'ref1 Object')).toEqual([]);
    expect(rows(source, clipped, 'ref1 Object', "'a'")).toEqual([
      { name: 'kind', line: 2, spelled: '["a", "b"].includes(kind)', unneeded: ["'b'"], computed: ["'b'"], unreadable: 2 },
    ]);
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
    ['String(kind).startsWith("a")', "'a'"],
  ])('reads %s through the default or the conversion before it', (test, handed) => {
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

  it('names the outermost of two pieces that stand inside one another', () => {
    const source = fn('return /^a(?:b(?:c)?)?$/.test(kind);');
    expect(rows(source, "'a'")).toMatchObject([{ unneeded: ['(?:b(?:c)?)?'] }]);
    expect(rows(source, "'a'", "'ab'")).toMatchObject([{ unneeded: ['(?:c)?'], computed: ["'abc'"] }]);
  });
});
