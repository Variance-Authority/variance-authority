// compass: variance-authority.report
import { describe, expect, it } from 'vitest';
import { colourings, placed } from './colour.js';
import { mapPane } from './pane.js';
import { listedDirectories, MOST, pictureOf, recordedBy, type DrawnMap, type MapPackage } from './code-map.js';
import { listed } from './rows.js';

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

describe('colour by area', () => {
  it('names each area with its own colour, and what is in none', () => {
    const map: DrawnMap = {
      ...drawn([packageAt('a', 1, '1'), packageAt('b', 2, '2.1'), { ...packageAt('loose', 1, ''), area: undefined }]),
      areas: ['1', '2', '2.1'].map((id) => ({ id, name: `n${id}`, packages: 1, low: 1, high: 1, median: 1 })),
    };
    const picture = pictureOf(map, undefined);
    const { buckets, of } = colourings(picture, map, 'nothing is recorded').find(({ id }) => id === 'area')!;
    expect(buckets.map(({ name }) => name)).toEqual(['1 n1', '2 n2', 'no area']);
    expect(new Set(buckets.map(({ colour }) => colour)).size).toBe(3);
    expect(picture.boxes.map((box) => [box.name, buckets[of(box)[0]!.bucket]!.name])).toEqual([['a', '1 n1'], ['b', '2 n2'], ['loose', 'no area']]);
  });
});

describe('colour by layer', () => {
  const named = (...layers: number[]) => {
    const map = drawn(layers.map((layer, at) => packageAt(`p${at}`, layer, '1')));
    const picture = pictureOf(map, undefined);
    const { buckets, of } = colourings(picture, map, 'nothing is recorded').find(({ id }) => id === 'layer')!;
    return picture.boxes.map((box) => buckets[of(box)[0]!.bucket]!.name);
  };

  it('puts every package in the bucket that names its layer', () => {
    expect(named(1, 2, 3)).toEqual(['layer 1', 'layer 2', 'layer 3']);
    for (const name of named(...Array.from({ length: 23 }, (_, at) => at + 1)).entries()) {
      const [low, high = low] = name[1].replace(/^layers? /u, '').split('–').map(Number);
      expect(name[0] + 1).toBeGreaterThanOrEqual(low!);
      expect(name[0] + 1).toBeLessThanOrEqual(high!);
    }
  });

  it('names its buckets at once however far apart published layers stand', () => {
    expect(named(1, 1e15)[0]).toMatch(/^layers 1–/u);
  });
});

describe('what the Map says above its picture', () => {
  it('is why there is no picture, where the map could not be read', () => {
    expect(mapPane({ unread: 'the code map could not be read: cut short' }).tab.facts()).toEqual([['map', 'the code map could not be read: cut short']]);
  });

  it('is that the map is out of date, once the source index has moved', () => {
    const named = (current: boolean) => mapPane({ ...drawn([packageAt('a', 1, '1')]), current }).tab.facts().map(([name]) => name);
    expect([named(true), named(false)]).toEqual([['tests'], ['out of date', 'tests']]);
  });
});

describe('what the record holds of a directory', () => {
  it('is counted for the package that lists it and for the folder itself, and a file under neither for none', () => {
    const folder = (name: string) => ({ folder: name, layer: 1, takes: [], counts: [], unlisted: 0 });
    const map = drawn([{ ...packageAt('root', 1, '1'), directory: '.', folders: [folder(''), folder('lib')] }, { ...packageAt('kit', 1, '1'), folders: [folder('src')] }]);
    expect([...listedDirectories(map).keys()]).toEqual(['', 'packages/kit', 'lib', 'packages/kit/src']);

    const modules = listed({ id: 'modules', label: '', hint: '' }, ['regions', 'regions no test entered'], [[4, 1], [2, 2], [3, 0], [9, 9]]);
    const { packages, folders } = recordedBy(map, { modules, under: [0, 2, 3, -1] });

    expect([...packages]).toEqual([['.', { rows: [0, 1], regions: 6, entered: 3 }], ['packages/kit', { rows: [2], regions: 3, entered: 3 }]]);
    expect([...folders]).toEqual([['', { rows: [0], regions: 4, entered: 3 }], ['lib', { rows: [1], regions: 2, entered: 0 }], ['packages/kit/src', { rows: [2], regions: 3, entered: 3 }]]);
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
