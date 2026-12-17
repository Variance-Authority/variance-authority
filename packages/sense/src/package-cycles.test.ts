import { describe, expect, it } from 'vitest';
import { cycleMoves, packageCycles, type CyclePackage } from './package-cycles.js';

/** A map from `name: [layer, ...what it takes]`, with the layers a code map gives: one for a whole cycle. */
function mapped(entries: Record<string, readonly [number, ...string[]]>): CyclePackage[] {
  return Object.entries(entries).map(([name, [layer, ...takes]]) => ({ package: name, layer, takes }));
}

const CHAIN = mapped({ core: [1], helper: [2, 'core'], feature: [3, 'helper'], app: [4, 'feature'] });
const CYCLE = mapped({ core: [1, 'feature'], helper: [1, 'core'], feature: [1, 'helper'], app: [2, 'feature'] });

describe('packageCycles', () => {
  it('finds none where every import points down', () => {
    expect(packageCycles(CHAIN)).toEqual([]);
  });

  it('names the packages of each cycle apart, the largest first, and not the one that stands on them', () => {
    expect(packageCycles([...CYCLE, ...mapped({ y: [1, 'x'], x: [1, 'y'] })])).toEqual([['core', 'feature', 'helper'], ['x', 'y']]);
  });
});

describe('cycleMoves', () => {
  it('names the cycle a change closed and the import that closed it', () => {
    expect(cycleMoves(CHAIN, CYCLE)).toEqual({
      now: [{ packages: ['core', 'feature', 'helper'], added: [{ from: 'core', to: 'feature' }] }],
      gone: [],
    });
  });

  it('says nothing of a cycle both maps hold with the same packages, though an import inside it changed', () => {
    const tighter = mapped({ core: [1, 'feature', 'helper'], helper: [1, 'core'], feature: [1, 'helper'], app: [2, 'feature'] });
    expect(cycleMoves(CYCLE, tighter)).toEqual({ now: [], gone: [] });
  });

  it('names a cycle the change opened, with the import it removed', () => {
    expect(cycleMoves(CYCLE, CHAIN)).toEqual({
      now: [],
      gone: [{ packages: ['core', 'feature', 'helper'], removed: [{ from: 'core', to: 'feature' }] }],
    });
  });

  it('names a cycle that took another package in, whole, with the import that did it', () => {
    const wider = mapped({ core: [1, 'feature', 'app'], helper: [1, 'core'], feature: [1, 'helper'], app: [1, 'feature'] });
    expect(cycleMoves(CYCLE, wider)).toEqual({
      now: [{ packages: ['app', 'core', 'feature', 'helper'], added: [{ from: 'core', to: 'app' }] }],
      gone: [],
    });
  });

  it('names the import that made two cycles one', () => {
    const two = mapped({ a: [1, 'b'], b: [1, 'a'], x: [2, 'y', 'a'], y: [2, 'x'] });
    const one = mapped({ a: [1, 'b', 'x'], b: [1, 'a'], x: [1, 'y', 'a'], y: [1, 'x'] });
    expect(cycleMoves(two, one)).toEqual({ now: [{ packages: ['a', 'b', 'x', 'y'], added: [{ from: 'a', to: 'x' }] }], gone: [] });
  });

  it('names every import that closed a cycle, by the package that takes and then by the one taken', () => {
    const closed = mapped({ z: [1, 'y', 'x'], y: [1, 'z'], x: [1, 'z'] });
    const added = [{ from: 'x', to: 'z' }, { from: 'z', to: 'x' }, { from: 'z', to: 'y' }];
    expect(cycleMoves(mapped({ x: [1], z: [1], y: [2, 'z'] }), closed)).toEqual({ now: [{ packages: ['x', 'y', 'z'], added }], gone: [] });
  });

  it('says nothing of a cycle that only lost a package', () => {
    const narrower = mapped({ core: [1, 'helper'], helper: [1, 'core'], feature: [2, 'helper'], app: [3, 'feature'] });
    expect(cycleMoves(CYCLE, narrower)).toEqual({ now: [], gone: [] });
  });
});
