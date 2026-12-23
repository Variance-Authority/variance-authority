// compass: variance-authority.reach
/**
 * `undefined` and `null` where the source says which of them a value no
 * parameter holds can be: a class the text never makes is not asked for,
 * unless a story noted that value holding it.
 */

import { describe, expect, it, vi } from 'vitest';
import { CHARGE, told } from './grow-values-route.fixture.js';
import { CHARGES, USES, charged, grow, values } from './grow-values.fixture.js';

vi.mock('@variance-authority/sense/story', async (importActual) => {
  const { listStories, readHanded } = await import('./grow-values-route.fixture.js');
  return { ...(await importActual<typeof import('@variance-authority/sense/story')>()), listStories, readHanded };
});

/** Each value as its site and the classes no case handed it. */
async function asked(text: string, notes: readonly string[], more: readonly string[] = []): Promise<Record<string, readonly string[]>> {
  told.stories = new Map([[CHARGES, notes], ...(more.length === 0 ? [] : [[USES, more] as const])]);
  const [of] = await values(await charged(text));
  return Object.fromEntries((of?.params ?? []).map((one) => [one.site ?? one.name, one.unhanded.map((kind) => kind.class)]));
}

const lines = (...text: string[]): string => [...text, ''].join('\n');

describe('the nullish classes the source never makes', () => {
  // superjson 2.2.7 `copyObject`: `null` is what `Object.create(null)` hands it, and the source makes no other of the four.
  it('asks for null of a prototype and not undefined, and for neither of what Object.keys returned', async () => {
    const text = lines(
      'export function charge(target: object): unknown {',
      '  const prototype = Object.getPrototypeOf(target);',
      '  if (prototype !== Object.prototype || prototype.constructor !== Object) return target;',
      '  const keys = Object.keys(target);',
      '  return keys.length;',
      '}',
    );
    expect(await asked(text, ['handed target=ref1 Object', 'returned prototype@3:41=ref2 Object', 'returned keys@5:10=ref3 Array(1)']))
      .toMatchObject({ 'prototype@3:41': ['null'], 'keys@5:10': [] });
    const { out } = await grow(await charged(text), '--file', CHARGE, '--function', 'charge');
    expect(out).toContain('null = fc.constant(null)');
    expect(out).not.toContain('undefined = fc.constant(undefined)');
  });

  it('asks for neither of a local that holds an object literal, and for both once a call is written into it', async () => {
    const held = lines('export function charge(a: string): unknown {', '  const context = { a };', '  return context.a;', '}');
    expect(await asked(held, ["handed a='x'", 'returned context@3:10=ref1 Object'])).toMatchObject({ 'context@3:10': [] });

    const written = lines('export function charge(a: string): unknown {', '  let context = { a };', '  context = load(a);', '  return context.a;', '}');
    expect(await asked(written, ["handed a='x'", 'returned context@4:10=ref1 Object'])).toMatchObject({ 'context@4:10': ['undefined', 'null'] });
  });

  it('asks for neither nullish class a comparison names of a value that is never one', async () => {
    const text = lines('export function charge(a: object): unknown {', '  const keys = Object.keys(a);', '  return keys === undefined || keys === null ? 0 : 1;', '}');
    expect(await asked(text, ['handed a=ref1 Object', 'returned keys@3:10=ref2 Array(1)', 'returned keys@3:32=ref2 Array(1)']))
      .toMatchObject({ 'keys@3:10': [], 'keys@3:32': [] });
  });

  it('asks for both of a value a story noted holding a class the source says it never does, wherever it was noted, at its first place', async () => {
    const text = lines(
      'export function charge(a: object): unknown {',
      '  const keys = Object.keys(a);',
      '  if (keys) return 1;',
      '  return keys ?? 0;',
      '}',
    );
    const first = ['handed a=ref1 Object', 'returned keys@3:7=ref2 Array(1)'];
    expect(await asked(text, first, ['handed a=ref3 Object', 'returned keys@4:10=ref4 Array(1)']))
      .toMatchObject({ 'keys@3:7': [], 'keys@4:10': [] });
    // A test that mocks `Object.keys`: what ran is what is so, of the local and not of one place that reads it.
    expect(await asked(text, first, ['handed a=ref3 Object', 'returned keys@4:10=null']))
      .toMatchObject({ 'keys@3:7': ['undefined', 'null'], 'keys@4:10': [] });
  });
});
