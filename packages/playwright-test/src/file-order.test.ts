import { resolve } from 'node:path';
import type { Suite } from '@playwright/test/reporter';
import { beforeEach, describe, expect, it } from 'vitest';
import { orderFiles } from './file-order.js';

const root = resolve('/checkout');
const held = async () => ({ recording: 'coverage.bin', times: new Map([['a.spec.ts', 10], ['b.spec.ts', 300], ['c.spec.ts', 90]]) });

const told: string[] = [];
const say = (line: string) => void told.push(line);
beforeEach(() => { told.length = 0; });

/** A project's suite, whose `entries` is the array Playwright makes its groups from. */
function projectOf(files: readonly string[]): { project: Suite; files: readonly Suite[]; order: () => string[] } {
  const entries = files.map((file) => ({ type: 'file', title: file, location: { file: resolve(root, file), line: 0, column: 0 } })) as unknown as Suite[];
  const project = { type: 'project', title: 'chromium', entries: () => entries } as unknown as Suite;
  return { project, files: [...entries], order: () => entries.map((file) => file.title) };
}

describe('the order Playwright starts a project\'s files in', () => {
  it('is the recorded times, longest first, when nothing says how near a file is', async () => {
    const one = projectOf(['a.spec.ts', 'b.spec.ts', 'c.spec.ts']);

    await orderFiles(new Map([[one.project, one.files]]), root, { times: held, hops: async () => () => undefined, say });

    expect(one.order()).toEqual(['b.spec.ts', 'c.spec.ts', 'a.spec.ts']);
    expect(told).toEqual(['variance-authority: files start longest first, by the times recorded at coverage.bin; none is within two imports of the change']);
  });

  it('is nearest the change first, the longest of each distance ahead', async () => {
    const one = projectOf(['a.spec.ts', 'b.spec.ts', 'c.spec.ts']);
    const hops = new Map([['a.spec.ts', 0], ['b.spec.ts', 4], ['c.spec.ts', 1]]);

    await orderFiles(new Map([[one.project, one.files]]), root, { times: held, hops: async () => (file) => hops.get(file), say });

    expect(one.order()).toEqual(['c.spec.ts', 'a.spec.ts', 'b.spec.ts']);
  });

  it('is of the files the run keeps, and loses none of the others', async () => {
    const one = projectOf(['a.spec.ts', 'b.spec.ts', 'c.spec.ts']);

    await orderFiles(new Map([[one.project, one.files.filter((file) => file.title !== 'b.spec.ts')]]), root, { times: held, hops: async () => () => undefined, say });

    expect(one.order().filter((file) => file !== 'b.spec.ts')).toEqual(['c.spec.ts', 'a.spec.ts']);
    expect(one.order()).toContain('b.spec.ts');
  });

  it('is Playwright\'s own when no time is read', async () => {
    const one = projectOf(['c.spec.ts', 'a.spec.ts', 'b.spec.ts']);

    await orderFiles(new Map([[one.project, one.files]]), root, { times: async () => ({ unread: 'nothing is recorded there' }), hops: async () => () => undefined, say });

    expect(one.order()).toEqual(['c.spec.ts', 'a.spec.ts', 'b.spec.ts']);
    expect(told).toEqual(["variance-authority: files start in the runner's own order; no times at the record: nothing is recorded there"]);
  });

  it('reads no record when no project runs two files, so there is nothing to order', async () => {
    const one = projectOf(['a.spec.ts']);

    await orderFiles(new Map([[one.project, one.files]]), root, { times: () => Promise.reject(new Error('read')), hops: async () => () => undefined, say });

    expect(one.order()).toEqual(['a.spec.ts']);
  });
});
