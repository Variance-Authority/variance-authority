// compass: variance-authority.report
import { describe, expect, it } from 'vitest';
import { colourings, placed } from './colour.js';
import { mapPane } from './pane.js';
import { foldersOf, listedDirectories, MOST, pictureOf, recordedBy, type DrawnMap, type MapPackage, type Picture } from './code-map.js';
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
    const { buckets, of } = colourings(picture, map, { missing: 'nothing is recorded' }).find(({ id }) => id === 'area')!;
    expect(buckets.map(({ name }) => name)).toEqual(['1 n1', '2 n2', 'no area']);
    expect(new Set(buckets.map(({ colour }) => colour)).size).toBe(3);
    expect(picture.boxes.map((box) => [box.name, buckets[of(box)[0]!.bucket]!.name])).toEqual([['a', '1 n1'], ['b', '2 n2'], ['loose', 'no area']]);
  });
});

describe('colour by layer', () => {
  const named = (...layers: number[]) => {
    const map = drawn(layers.map((layer, at) => packageAt(`p${at}`, layer, '1')));
    const picture = pictureOf(map, undefined);
    const { buckets, of } = colourings(picture, map, { missing: 'nothing is recorded' }).find(({ id }) => id === 'layer')!;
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

describe('colour by role of files', () => {
  it('splits a package by its counts, and one that holds none is in the bucket without a colour', () => {
    const map: DrawnMap = { ...drawn([{ ...packageAt('a', 1, '1'), folders: [{ folder: 'src', layer: 1, takes: [], counts: [3, 1], unlisted: 0 }] }, packageAt('b', 1, '1')]), roles: ['source', 'test'] };
    const picture = pictureOf(map, undefined);
    const { buckets, of } = colourings(picture, map, { missing: 'nothing is recorded' }).find(({ id }) => id === 'role')!;
    expect(picture.boxes.map((box) => of(box).map(({ bucket, share }) => [buckets[bucket]!.name, share]))).toEqual([[['source', 0.75], ['test', 0.25]], [['no counted file', 1]]]);
  });
});

describe('colour by grade', () => {
  const folder = (name: string) => ({ folder: name, layer: 1, takes: [], counts: [], unlisted: 0 });
  const grades = ['F', 'E', 'D', 'C', 'CC'];
  const split = (picture: Picture, map: DrawnMap, counts: Readonly<Record<string, readonly number[]>>) => {
    const { buckets, of } = colourings(picture, map, { grades: { grades, counts, left: [] } }).find(({ id }) => id === 'grade')!;
    return picture.boxes.map((box) => of(box).map(({ bucket, share }) => [buckets[bucket]!.name, share]));
  };

  it('splits a package and a folder in the proportions of their own counts, and draws one nothing recorded apart from one with no function graded', () => {
    const map = drawn([{ ...packageAt('a', 1, '1'), folders: [folder('src'), folder('lib')] }, packageAt('b', 1, '1'), packageAt('c', 1, '1')]);
    const counts = { 'packages/a': [1, 0, 1, 2, 0], 'packages/a/src': [0, 0, 0, 2, 0], 'packages/a/lib': [1, 0, 1, 0, 0], 'packages/c': [0, 0, 0, 0, 0] };
    expect(split(pictureOf(map, undefined), map, counts)).toEqual([[['C', 0.5], ['D', 0.25], ['F', 0.25]], [['nothing recorded', 1]], [['recorded, no function graded', 1]]]);
    expect(split(foldersOf(map.packages[0]!, undefined)!, map, counts)).toEqual([[['C', 1]], [['D', 0.5], ['F', 0.5]]]);
  });

  it('splits an area by the sum of the counts of its packages', () => {
    const map = drawn(Array.from({ length: MOST + 1 }, (_, at) => packageAt(`p${at}`, 1, '1')));
    expect(split(pictureOf(map, undefined), map, { 'packages/p0': [3, 0, 0, 0, 0], 'packages/p1': [0, 1, 0, 4, 0] })).toEqual([[['C', 0.5], ['E', 0.125], ['F', 0.375]]]);
  });

  it('reads a package at the root of the checkout by the directory the counts spell it as', () => {
    const map = drawn([{ ...packageAt('solo', 1, '1'), directory: '.' }]);
    expect(split(pictureOf(map, undefined), map, { '': [0, 0, 0, 1, 0] })).toEqual([[['C', 1]]]);
  });

  it('draws a directory nothing recorded as that, whatever it is called', () => {
    const map = drawn([{ ...packageAt('a', 1, '1'), directory: 'constructor' }, packageAt('b', 1, '1')]);
    expect(split(pictureOf(map, undefined), map, { 'packages/b': [0, 0, 0, 1, 0] })).toEqual([[['nothing recorded', 1]], [['C', 1]]]);
  });

  it('cannot be chosen where the functions were not graded, and says why, and can where none was recorded', () => {
    const map = drawn([packageAt('a', 1, '1')]);
    const absent = (read: Parameters<typeof colourings>[2]) => colourings(pictureOf(map, undefined), map, read).find(({ id }) => id === 'grade')!.absent;
    expect([absent({ missing: 'the Tribunal holds no record' }), absent({ grades: { unread: 'no addon' } }), absent({ grades: { grades, counts: {}, left: [] } })]).toEqual(['the Tribunal holds no record', 'no addon', undefined]);
  });
});

describe('colour by this change', () => {
  const read = (edited: readonly string[]) => ({ base: 'abc1234', mainline: 'origin/main', files: edited.length, outside: 0, edited });
  const split = (picture: Picture, map: DrawnMap, edited: readonly string[]) => {
    const { buckets, of } = colourings(picture, map, { change: read(edited) }).find(({ id }) => id === 'change')!;
    return picture.boxes.map((box) => of(box).map(({ bucket, share }) => [buckets[bucket]!.name, share]));
  };
  const [EDITED, STANDS, NEITHER] = ['edited', 'stands on an edited package', 'neither'];

  it('parts an edited package, one that imports it through another, and one that does neither', () => {
    const map = drawn([packageAt('core', 1, '1'), packageAt('kit', 2, '1', ['core']), packageAt('app', 3, '1', ['kit']), packageAt('lone', 1, '1')]);
    expect(split(pictureOf(map, undefined), map, ['packages/core'])).toEqual([[[EDITED, 1]], [[STANDS, 1]], [[STANDS, 1]], [[NEITHER, 1]]]);
  });

  it('keeps an edited package edited where it stands on another, and ends where packages import each other', () => {
    const map = drawn([packageAt('a', 1, '1', ['b']), packageAt('b', 1, '1', ['a']), packageAt('c', 1, '1')]);
    expect(split(pictureOf(map, undefined), map, ['packages/a'])).toEqual([[[EDITED, 1]], [[STANDS, 1]], [[NEITHER, 1]]]);
    expect(split(pictureOf(map, undefined), map, ['packages/a', 'packages/b'])).toEqual([[[EDITED, 1]], [[EDITED, 1]], [[NEITHER, 1]]]);
  });

  it('splits an area by its packages', () => {
    const map = drawn(Array.from({ length: MOST + 8 }, (_, at) => packageAt(`p${at}`, 1, '1', at === 1 ? ['p0'] : [])));
    expect(split(pictureOf(map, undefined), map, ['packages/p0'])).toEqual([[[EDITED, 1 / 128], [STANDS, 1 / 128], [NEITHER, 126 / 128]]]);
  });

  it('is not offered where no change was read, and cannot be chosen where there is none to draw', () => {
    const map = drawn([packageAt('a', 1, '1')]);
    const way = (change?: Parameters<typeof colourings>[2]['change']) => colourings(pictureOf(map, undefined), map, { change }).find(({ id }) => id === 'change');
    expect(way()).toBeUndefined();
    expect([way(read([]))!.absent, way({ unread: 'no mainline' })!.absent, way(read(['packages/a']))!.absent]).toEqual(['no file of a package differs from abc1234', 'no mainline', undefined]);
    const folder = (name: string) => ({ folder: name, layer: 1, takes: [], counts: [], unlisted: 0 });
    const folders = foldersOf({ ...map.packages[0]!, folders: [folder('src'), folder('lib')] }, undefined)!;
    expect(colourings(folders, map, { change: read(['packages/a']) }).find(({ id }) => id === 'change')!.absent).toBe('it is drawn for a package, not for a folder');
  });
});

describe('colour by how often it changes', () => {
  const read = (commits: Readonly<Record<string, number>>) => ({ mainline: 'origin/main', after: '2026-06-01', shallow: false, read: 9, counted: 4, commits });
  const way = (picture: Picture, map: DrawnMap, landed?: Parameters<typeof colourings>[2]['landed']) => colourings(picture, map, { landed }).find(({ id }) => id === 'landed');
  const split = (picture: Picture, map: DrawnMap, commits: Readonly<Record<string, number>>) => {
    const { buckets, of } = way(picture, map, read(commits))!;
    return picture.boxes.map((box) => of(box).map(({ bucket, share }) => [buckets[bucket]!.name, share]));
  };

  it('has a bucket for each count there is, the most commits first, and one for no commit', () => {
    const map = drawn([packageAt('a', 1, '1'), packageAt('b', 1, '1'), packageAt('c', 1, '1')]);
    const commits = { 'packages/a': 3, 'packages/b': 1 };
    expect(way(pictureOf(map, undefined), map, read(commits))!.buckets.map(({ name }) => name)).toEqual(['3 commits', '1 commit', 'no commit']);
    expect(split(pictureOf(map, undefined), map, commits)).toEqual([[['3 commits', 1]], [['1 commit', 1]], [['no commit', 1]]]);
  });

  it('gathers many counts into five buckets that name the counts they hold', () => {
    const map = drawn([1, 2, 3, 4, 5, 6, 40].map((_, at) => packageAt(`p${at}`, 1, '1')));
    const commits = Object.fromEntries([1, 2, 3, 4, 5, 6, 40].map((count, at) => [`packages/p${at}`, count]));
    expect(way(pictureOf(map, undefined), map, read(commits))!.buckets.map(({ name }) => name)).toEqual(['40 commits', '6 commits', '4–5 commits', '3 commits', '1–2 commits', 'no commit']);
  });

  it('splits an area by its packages, and reads a package at the root of the checkout', () => {
    const many = drawn(Array.from({ length: MOST + 8 }, (_, at) => packageAt(`p${at}`, 1, '1')));
    expect(split(pictureOf(many, undefined), many, { 'packages/p0': 2 })).toEqual([[['2 commits', 1 / 128], ['no commit', 127 / 128]]]);
    const root = drawn([{ ...packageAt('root', 1, '1'), directory: '' }]);
    expect(split(pictureOf(root, undefined), root, { '': 2 })).toEqual([[['2 commits', 1]]]);
  });

  it('is not offered where no commit was read, and cannot be chosen where there is none to draw', () => {
    const map = drawn([packageAt('a', 1, '1')]);
    expect(way(pictureOf(map, undefined), map)).toBeUndefined();
    expect([read({}), { unread: 'no history' }, read({ 'packages/a': 1 })].map((landed) => way(pictureOf(map, undefined), map, landed)!.absent)).toEqual(['no commit since 2026-06-01 changed source of a package here', 'no history', undefined]);
  });

  it('puts three figures on a package, and says which is missing', () => {
    const map = drawn([packageAt('core', 1, '1'), packageAt('kit', 2, '1', ['core']), packageAt('app', 3, '1', ['kit'])]);
    const facts = (beside: Parameters<typeof mapPane>[1]) => mapPane(map, beside).detail('package', 'core')!.facts.filter(([name]) => ['commits', 'packages that stand on it', 'its own tests entered'].includes(name));
    const landed = read({ 'packages/core': 3 });
    expect(facts({ landed })).toEqual([['commits', '3 since 2026-06-01'], ['packages that stand on it', 2], ['its own tests entered', 'nothing recorded']]);
    expect(facts({ landed, own: { packages: { 'packages/core': { regions: 4, any: 4, own: 1 } }, uncounted: {}, left: [] } })[2]).toEqual(['its own tests entered', '25% of 4 regions']);
    expect(facts({ landed, own: { unread: 'no suite recorded cases' } })[2]).toEqual(['its own tests entered', 'not counted: no suite recorded cases']);
    expect(facts({ landed: { unread: 'no history' } })[0]).toEqual(['commits', 'not read: no history']);
  });

  it('says a count may be short wherever it stands, in a shallow clone', () => {
    const map = drawn([packageAt('core', 1, '1')]);
    const landed = { ...read({}), shallow: true };
    expect(way(pictureOf(map, undefined), map, landed)!.absent).toBe('no commit this shallow clone holds since 2026-06-01 changed source of a package here');
    expect(mapPane(map, { landed }).detail('package', 'core')!.facts.find(([name]) => name === 'commits')).toEqual(['commits', '0 since 2026-06-01, of those this shallow clone holds']);
  });
});

describe('what the Map says above its picture', () => {
  it('is which suites the grades leave out, on every page that draws them', () => {
    const folder = (name: string) => ({ folder: name, layer: 1, takes: [], counts: [], unlisted: 0 });
    const map: DrawnMap = { ...drawn([{ ...packageAt('a', 1, '1'), folders: [folder('src'), folder('lib')] }]), areas: [{ id: '1', name: 'one', packages: 1, low: 1, high: 1, median: 1 }] };
    const { tab, detail } = mapPane(map, { grades: { grades: ['F'], counts: {}, left: ['e2e: its record does not read'] } });
    const facts = [tab.facts(), ...[['area', '1'], ['package', 'a'], ['folder', 'a#src']].map(([kind, key]) => detail(kind!, key!)!.facts)];
    expect(facts.map((held) => held.filter(([name]) => name === 'not in the grades'))).toEqual(facts.map(() => [['not in the grades', 'e2e: its record does not read']]));
  });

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

describe('colour by unmerged work', () => {
  const change = (place: string, files: Readonly<Record<string, readonly string[]>>) => ({ places: [place], files });
  const read = (...changes: ReturnType<typeof change>[]) => ({ at: '2026-06-15T12:00:00.000Z', mainline: 'origin/main', changes, outside: 0, missed: [] });
  const way = (picture: Picture, map: DrawnMap, concurrent?: Parameters<typeof colourings>[2]['concurrent']) => colourings(picture, map, { concurrent }).find(({ id }) => id === 'concurrent');

  it('counts the changes that edit a package, not the files they edit, and keeps one for none', () => {
    const map = drawn([packageAt('a', 1, '1'), packageAt('b', 1, '1'), packageAt('c', 1, '1')]);
    const held = way(pictureOf(map, undefined), map, read(change('one', { 'packages/a': ['x', 'y', 'z'] }), change('two', { 'packages/a': ['x'], 'packages/b': ['w'] })))!;
    expect(pictureOf(map, undefined).boxes.map((box) => held.of(box).map(({ bucket }) => held.buckets[bucket]!.name))).toEqual([['2 unmerged changes'], ['1 unmerged change'], ['no unmerged change']]);
  });

  it('is not offered where nothing was read, and cannot be chosen where no change edits a package', () => {
    const map = drawn([packageAt('a', 1, '1')]);
    expect(way(pictureOf(map, undefined), map)).toBeUndefined();
    expect([read(change('one', {})), { unread: 'no mainline' }, read(change('one', { 'packages/a': ['x'] }))].map((concurrent) => way(pictureOf(map, undefined), map, concurrent)!.absent)).toEqual(['no unmerged change that was read edits a package here', 'no mainline', undefined]);
  });

  it('says how many files the changes edit in no package of the map', () => {
    const said = (outside: number) => mapPane(drawn([packageAt('a', 1, '1')]), { concurrent: { ...read(change('one', { 'packages/a': ['x'] })), outside } }).tab.facts().find(([fact]) => fact === 'unmerged work')![1];
    expect([0, 1, 2].map((outside) => String(said(outside)).split('; ').slice(1))).toEqual([['1 of them edits a package here'], ['1 of them edits a package here', '1 file they edit is in no package of this map'], ['1 of them edits a package here', '2 files they edit are in no package of this map']]);
  });

  it('lists, for a package, each change with its own files, and sets no file above another for being edited twice', () => {
    const map = drawn([packageAt('a', 1, '1')]);
    const { tables } = mapPane(map, { concurrent: read(change('one', { 'packages/a': ['x', 'y'] }), change('two', { 'packages/a': ['y'] })) }).detail('package', 'a')!;
    const files = tables.find(({ id }) => id === 'unmerged-files')!;
    expect(files.count).toBe(3);
    expect([0, 1, 2].map((row) => files.columns.map((column) => column.at(row)))).toEqual([['one', 'x'], ['one', 'y'], ['two', 'y']]);
  });
});
