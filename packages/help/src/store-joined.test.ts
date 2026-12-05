import { describe, expect, it } from 'vitest';
import type { Entry, Help, Use } from '@variance-authority/package/help';
import { stored } from './__fixtures__/imported-by-path.js';

/**
 * No row of the store holds a figure joined across the files that own the
 * rows: who imports an entry, how often, and the order an opening lists its
 * entries in are counted off the sites when the store is read. A store a
 * one-file edit could replace a file's rows in cannot carry them.
 */

const site = (by: string, at: string): Use => ({ by, at, line: 1, kind: 'source', type: false });

/** An entry of `@acme/lib` whose counts say `said`, whatever its `sites` say. */
const entry = (name: string, sites: readonly Use[], said: Pick<Entry, 'usedBy' | 'uses'>): Entry => ({
  name, kind: 'function', at: 'packages/lib/src/index.ts', declared: name, line: 1, ...said, sites, throughDefault: [],
});

const help = (entries: readonly Entry[]): Help => ({
  packages: [{ name: '@acme/lib', declared: { main: 'src/index.ts' }, entry: true, openings: [{ subpath: '.', source: 'packages/lib/src/index.ts', entries, whole: [] }] }],
  deep: [], byPath: [], unfollowed: [], exported: [], unreadable: [],
});

describe('the figures a store joins when it is read', () => {
  it('counts who imports an entry off its sites, not off what it was handed', () => {
    const [read] = stored(help([
      entry('greet', [site('@acme/app', 'apps/app/src/a.ts'), site('@acme/lib', 'packages/lib/src/self.ts'), site('@acme/app', 'apps/app/src/b.ts')], { usedBy: ['@acme/web'], uses: 9 }),
    ])).packages[0]!.openings[0]!.entries;

    expect(read).toMatchObject({ usedBy: ['@acme/app'], uses: 3 });
  });

  it('lists an opening by audience, then imports, then name, whatever order it was handed in', () => {
    const read = stored(help([
      entry('alone', [], { usedBy: ['@acme/a', '@acme/b'], uses: 2 }),
      entry('often', [site('@acme/app', 'apps/app/src/a.ts'), site('@acme/app', 'apps/app/src/b.ts')], { usedBy: [], uses: 0 }),
      entry('broad', [site('@acme/app', 'apps/app/src/a.ts'), site('@acme/web', 'apps/web/src/a.ts')], { usedBy: [], uses: 0 }),
      entry('below', [site('@acme/app', 'apps/app/src/c.ts')], { usedBy: [], uses: 0 }),
      entry('alike', [site('@acme/app', 'apps/app/src/d.ts')], { usedBy: [], uses: 0 }),
    ])).packages[0]!.openings[0]!.entries;

    expect(read.map((held) => held.name)).toEqual(['broad', 'often', 'alike', 'below', 'alone']);
  });
});
