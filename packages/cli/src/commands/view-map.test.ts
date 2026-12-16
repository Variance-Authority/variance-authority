// compass: variance-authority.reach.crossings
import { describe, expect, it } from 'vitest';
import { placed } from './view-map-colour.js';
import { MOST, pictureOf, type DrawnMap, type MapPackage } from './view-map.js';

const packageAt = (name: string, layer: number, area: string, takes: readonly string[] = []): MapPackage => ({ package: name, directory: `packages/${name}`, layer, takes, area });
const drawn = (packages: readonly MapPackage[]): DrawnMap => ({
  current: true,
  roles: [],
  packages,
  areas: [{ id: '1', name: 'one', packages: packages.length, low: 1, high: 9, median: 7 }],
});

describe('what one picture holds', () => {
  const count = (packages: number) => pictureOf(drawn(Array.from({ length: packages }, (_, at) => packageAt(`p${at}`, 1, '1'))), undefined).boxes.length;

  it('is every package up to the limit, and areas past it', () => {
    expect([count(MOST), count(MOST + 1)]).toEqual([MOST, 1]);
  });
});

describe('where a box of the Map stands', () => {
  it('is the layer the code map gives an area, and the span it gives it', () => {
    const { boxes } = pictureOf(drawn(Array.from({ length: MOST + 1 }, (_, at) => packageAt(`p${at}`, 1 + (at % 2), '1'))), undefined);
    expect(boxes.map(({ kind, layer, note }) => ({ kind, layer, note }))).toEqual([{ kind: 'area', layer: 7, note: `${MOST + 1} packages, layers 1–9` }]);
  });

  it('is its own layer for a package of an area, whatever it takes inside that area', () => {
    const picture = pictureOf(drawn([packageAt('far', 63, '1'), packageAt('top', 50, '1', ['low']), packageAt('low', 2, '1')]), undefined, '1');
    const { at, rows } = placed(picture);
    expect(rows.map(({ label }) => label)).toEqual(['layer 63', 'layer 50', 'layer 2']);
    expect([...at].sort((a, b) => a[1].y - b[1].y).map(([key]) => key)).toEqual(['far', 'top', 'low']);
  });
});
