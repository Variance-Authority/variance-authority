import { describe, expect, it } from 'vitest';
import type { DrawnMap } from './code-map.js';
import { decodeMap, encodeMap } from './published.js';

const map: DrawnMap = {
  current: true,
  areas: [{ id: '1', name: 'kit', packages: 1, low: 1, high: 1, median: 1 }],
  roles: ['production', 'test'],
  packages: [
    { package: '@t/kit', directory: 'packages/kit', layer: 1, takes: ['@t/core'], area: '1', folders: [{ folder: '', layer: 2, takes: [1], counts: [1, 1], unlisted: 0 }, { folder: 'src', layer: 1, takes: [], counts: [3, 0], unlisted: 2 }] },
    { package: '@t/core', directory: '.', layer: 1, takes: [] },
  ],
};
const published = { committed: '2026-01-02T03:04:05+00:00', map };
const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const [kit, core] = map.packages;
const folder = kit!.folders![0]!;

describe('a published map, read back', () => {
  it('is the map that was published', () => {
    expect(decodeMap(encodeMap(published))).toEqual(published);
  });

  it.each([
    ['is not JSON', new TextEncoder().encode('{')],
    ['is not an object', bytes(null)],
    ['names no commit time', bytes({ map })],
    ['holds no map', bytes({ committed: published.committed, map: { unread: 'none' } })],
    ['holds a map its source moved past', bytes({ ...published, map: { ...map, current: false } })],
    ['holds an area that is not one', bytes({ ...published, map: { ...map, areas: [{ id: '1' }] } })],
    ['holds a package whose name is not text', bytes({ ...published, map: { ...map, packages: [{ ...core, package: 1 }] } })],
    ['holds type-only targets whose names are not text', bytes({ ...published, map: { ...map, packages: [{ ...kit, typeOnlyTakes: [1] }] } })],
    ['holds a layer below none', bytes({ ...published, map: { ...map, packages: [{ ...core, layer: -1 }] } })],
    ['counts a folder by more roles than it names', bytes({ ...published, map: { ...map, packages: [{ ...kit, folders: [{ ...folder, takes: [], counts: [1, 1, 1] }] }] } })],
    ['has a folder take one its package does not list', bytes({ ...published, map: { ...map, packages: [{ ...kit, folders: [folder] }] } })],
  ])('is nothing when it %s', (_, read) => {
    expect(decodeMap(read)).toBeUndefined();
  });
});
