// compass: variance-authority.reach.crossings
import { describe, expect, it } from 'vitest';
import { layerCaseIndex } from './case-layer.js';
import { decodeCaseVisits, encodeCaseVisits, visitsOf, visitsOverIndex, type ReachedVisit } from './case-visits.js';
import { visitedRegions } from './case-readings.js';
import { decodeExecutionIndex } from './execution-format.js';
import { encodeAsSetExecutionIndex, openSetColumns } from './execution-set-format.js';
import { repinnedCases } from './milestone-repin.js';
import { ran } from './__fixtures__/case-indexes.js';

/** What a case did: each path with the regions that ran there, and the regions that ran on no page. */
interface Did {
  /** Absent for a case whose paths were not kept. */
  readonly visits?: readonly (readonly [path: string, regions: readonly string[]])[];
  readonly elsewhere?: readonly string[];
}

/** A case index as a recorder writes one; a region is spelled `file#name`. */
function index(cases: Readonly<Record<string, Did>>): Buffer {
  const ids = Object.keys(cases);
  const called = ids.map((id) => new Set([...(cases[id]!.visits ?? []).flatMap(([, regions]) => regions), ...(cases[id]!.elsewhere ?? [])]));
  const files = new Map<string, string[]>();
  for (const region of [...new Set(called.flatMap((regions) => [...regions]))].sort()) {
    const [file, name] = region.split('#') as [string, string];
    files.set(file, [...(files.get(file) ?? []), name]);
  }
  const modules = [...files].map(([file, names]) => ({
    file,
    blocks: names.map((name, at) => ({
      kind: 'function' as const, name, path: 'entry', startLine: at + 1, endLine: at + 1, source: true,
      crossings: ids.flatMap((_, test) => called[test]!.has(`${file}#${name}`) ? [{ test, distance: 0 }] : []),
    })),
  }));
  const visits = ids.map((id): ReachedVisit[] | undefined => cases[id]!.visits?.map(([path, regions]) => ({
    path,
    modules: modules.map(({ file, blocks }) => ({ id: file, hits: blocks.flatMap(({ name }, ordinal) => regions.includes(`${file}#${name}`) ? [ordinal] : []) })),
  })));
  const held = modules.map(({ file, blocks }) => ({ id: file, ordinals: blocks.map((_, ordinal) => ordinal), blocks }));
  return encodeAsSetExecutionIndex(
    { tests: ids.map((id) => ({ id, file: id.split(' > ')[0]!, name: id.split(' > ')[1]! })), modules },
    [],
    visits.every((kept) => kept === undefined) ? {} : { visits: visitsOverIndex(visits, held) },
  );
}

/** Each case back as {@link index} takes it, `null` for a case whose paths were not kept. */
function read(bytes: Uint8Array): Record<string, unknown> {
  return Object.fromEntries(decodeExecutionIndex(bytes).tests.map(({ id }) => {
    const visited = visitedRegions(bytes, id);
    if (visited === undefined) return [id, null];
    const on = (held: (visits: readonly number[]) => boolean) =>
      visited.regions.filter((region) => held(region.on)).map(({ region: [file, name] }) => `${file}#${name}`);
    return [id, { visits: visited.paths.map((path, visit) => [path, on((visits) => visits.includes(visit))]), elsewhere: on((visits) => visits.length === 0) }];
  }));
}

const A = 'a.spec.ts > buys';
const B = 'b.spec.ts > returns';
const BUYS = { visits: [['/', ['src/shop.ts#home']], ['/b', ['src/pay.ts#pay', 'src/shop.ts#home']], ['/', []]], elsewhere: ['src/api.ts#charge'] } as const;
const RETURNS = { visits: [['/orders/4711', ['src/shop.ts#home']]], elsewhere: [] } as const;

describe('a case\'s visits in the case index', () => {
  it('reads back each path in order, with the regions that ran on it and those that ran on none', () => {
    const bytes = index({ [A]: BUYS, [B]: RETURNS });

    expect(read(bytes)).toEqual({ [A]: BUYS, [B]: RETURNS });
    // The two sides read one spelling.
    const held = visitsOf(openSetColumns(bytes)!.testVisits, 0)!;
    expect(held.paths).toEqual(['/', '/b', '/']);
    expect(encodeCaseVisits(decodeCaseVisits(encodeCaseVisits(held)))).toEqual(encodeCaseVisits(held));
  });

  it('tells a case whose paths were not kept from one that visited none', () => {
    const bytes = index({ [A]: { elsewhere: ['src/api.ts#charge'] }, [B]: { visits: [], elsewhere: ['src/api.ts#charge'] } });

    expect(read(bytes)).toEqual({
      [A]: null,
      [B]: { visits: [], elsewhere: ['src/api.ts#charge'] },
    });
    const held = openSetColumns(bytes)!.testVisits;
    expect([visitsOf(held, 0), visitsOf(held, 1)?.paths]).toEqual([undefined, []]);
    expect(openSetColumns(index({ [A]: { elsewhere: ['src/api.ts#charge'] } }))!.testVisits).toBeUndefined();
  });

  it('refuses bytes that put a region on a visit, or in a set of visits, that they do not list', () => {
    const held = visitsOf(openSetColumns(index({ [A]: BUYS }))!.testVisits, 0)!;

    expect(() => decodeCaseVisits(encodeCaseVisits({ ...held, paths: held.paths.slice(0, 1) }))).toThrow();
    expect(() => decodeCaseVisits(encodeCaseVisits({ ...held, sets: [] }))).toThrow();
  });
});

describe('a case\'s visits carried between runs', () => {
  it('keeps the paths of a case the run did not run, and takes the run\'s for one it did', () => {
    const again = { visits: [['/a', ['src/new.ts#list']]], elsewhere: [] } as const;

    expect(read(layerCaseIndex(index({ [A]: BUYS, [B]: RETURNS }), index({ [A]: again }), ran(['a.spec.ts'])).merged)).toEqual({ [A]: again, [B]: RETURNS });
  });

  it('reads a case carried from a record that kept no paths as one whose paths were not kept', () => {
    const old = index({ [A]: { elsewhere: ['src/shop.ts#home'] }, [B]: { elsewhere: ['src/shop.ts#home'] } });

    expect(read(layerCaseIndex(old, index({ [A]: BUYS }), ran(['a.spec.ts'])).merged)).toEqual({ [A]: BUYS, [B]: null });
    expect(read(layerCaseIndex(index({ [A]: BUYS }), old, ran(['a.spec.ts', 'b.spec.ts'])).merged)).toEqual({ [A]: null, [B]: null });
  });

  it('keeps the paths of the checkout\'s cases when a repin lays them over a newer milestone', () => {
    expect(read(repinnedCases(index({ [B]: RETURNS }), index({ [A]: BUYS, [B]: { visits: [], elsewhere: ['src/shop.ts#home'] } }), new Set(['a.spec.ts'])).merged!)).toEqual({
      [A]: BUYS,
      [B]: RETURNS,
    });
  });
});
