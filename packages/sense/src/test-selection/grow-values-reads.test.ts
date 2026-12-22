// compass: variance-authority.reach
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { valuesOf, type UnhandedClass } from './grow-values.js';
import { regionGuards } from './region-effects.js';

/** What no case handed `name`, with `r` the parameter of the one function of `source` and `notes` what each case noted. */
function unhanded(source: string, name: string, ...notes: readonly string[]): readonly UnhandedClass[] {
  const root = mkdtempSync(join(tmpdir(), 'va-reads-'));
  writeFileSync(join(root, 'read.ts'), source);
  const read = regionGuards(root, new Map([['read.ts', undefined]])).get('read.ts')!;
  if ('unread' in read) throw new Error(read.unread);
  const own = read.find(({ parameters }) => parameters.includes('r'))!;
  const values = valuesOf(own.parameters, own.guards, notes.map((note, at) => ({ case: `case ${at}`, notes: [`handed ${note}`] })), undefined, own.reads);
  return values.find((one) => one.name === name)!.unhanded;
}

/** The rows for a value with a member, apart from those the guards rank. */
const members = (...given: Parameters<typeof unhanded>): readonly UnhandedClass[] => unhanded(...given).filter((one) => one.class.startsWith('a value with '));

const fn = (body: string): string => `export function read(r) {\n  return ${body};\n}\n`;

describe('a member no handed value has', () => {
  it.each([
    ["r.method || 'GET'", 'r.method || …'],
    ["r?.method || 'GET'", 'r.method || …'],
    ["r.method ?? 'GET'", 'r.method ?? …'],
    ["(r as Request)?.method ?? 'GET'", 'r.method ?? …'],
  ])('is named where a fallback stands in for it: %s', (body, guard) => {
    expect(members(fn(body), 'r', "r='/a'", 'r=5')).toEqual([{ class: 'a value with .method', tier: 1, line: 2, guard }]);
  });

  it('is named once, at the first line that reads it', () => {
    expect(members('export function read(r) {\n  const m = r.method || 1;\n  return r.method ?? m;\n}\n', 'r', 'r=true'))
      .toEqual([{ class: 'a value with .method', tier: 1, line: 2, guard: 'r.method || …' }]);
  });

  it('is named of a path one level below a parameter', () => {
    expect(members(fn("r.request?.method || 'GET'"), 'r.request', "r=ref1 Object, r.request='/a'"))
      .toEqual([{ class: 'a value with .method', tier: 1, line: 2, guard: 'r.request.method || …' }]);
  });

  it('goes before a class only tier 2 names', () => {
    expect(unhanded(fn("r?.method || 'GET'"), 'r', "r=''").map(({ class: one, tier }) => [one, tier])).toEqual(
      expect.arrayContaining([['a value with .method', 1]]));
    const tiers = unhanded(fn("r?.method || 'GET'"), 'r', "r=''").map(({ tier }) => tier);
    expect(tiers).toEqual([...tiers].sort());
  });

  it.each([
    ['an object was handed, whatever it holds', "r.method || 'GET'", ["r='/a'", 'r=ref1 Object']],
    ['every string has it', 'r.length || 1', ["r='/a'"]],
    ['only undefined was handed', "r?.method || 'GET'", ['r=undefined']],
    ['a nullish value was handed beside a string', "r?.method || 'GET'", ["r='/a'", 'r=null']],
    ['nothing was handed', "r.method || 'GET'", []],
    ['a note cut the string short', "r.method || 'GET'", [`r='${'a'.repeat(39)}…'`]],
    ['no fallback stands in for it', 'r.method', ["r='/a'"]],
  ])('is not named where %s', (_, body, notes) => {
    expect(members(fn(body), 'r', ...notes)).toEqual([]);
  });
});
