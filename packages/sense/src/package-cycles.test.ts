import { describe, expect, it } from 'vitest';
import { cycleMoves, packageCycles, type CyclePackage } from './package-cycles.js';

/** A map from `name: [what it takes]`. */
function mapped(entries: Record<string, readonly string[]>): CyclePackage[] {
  return Object.entries(entries).map(([name, takes]) => ({ package: name, takes }));
}

const CHAIN = mapped({ core: [], helper: ['core'], feature: ['helper'], app: ['feature'] });
const CYCLE = mapped({ core: ['feature'], helper: ['core'], feature: ['helper'], app: ['feature'] });

describe('packageCycles', () => {
  it('finds none where every import points down', () => {
    expect(packageCycles(CHAIN)).toEqual([]);
  });

  it('names the packages of each cycle apart, the largest first, and not the one that stands on them', () => {
    expect(packageCycles([...CYCLE, ...mapped({ y: ['x'], x: ['y'] })])).toEqual([['core', 'feature', 'helper'], ['x', 'y']]);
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
    const tighter = mapped({ core: ['feature', 'helper'], helper: ['core'], feature: ['helper'], app: ['feature'] });
    expect(cycleMoves(CYCLE, tighter)).toEqual({ now: [], gone: [] });
  });

  it('names a cycle the change opened, with the import it removed', () => {
    expect(cycleMoves(CYCLE, CHAIN)).toEqual({
      now: [],
      gone: [{ packages: ['core', 'feature', 'helper'], removed: [{ from: 'core', to: 'feature' }] }],
    });
  });

  it('names a cycle that took another package in, whole, with the import that did it', () => {
    const wider = mapped({ core: ['feature', 'app'], helper: ['core'], feature: ['helper'], app: ['feature'] });
    expect(cycleMoves(CYCLE, wider)).toEqual({
      now: [{ packages: ['app', 'core', 'feature', 'helper'], added: [{ from: 'core', to: 'app' }] }],
      gone: [],
    });
  });

  it('names the import that made two cycles one', () => {
    const two = mapped({ a: ['b'], b: ['a'], x: ['y', 'a'], y: ['x'] });
    const one = mapped({ a: ['b', 'x'], b: ['a'], x: ['y', 'a'], y: ['x'] });
    expect(cycleMoves(two, one)).toEqual({ now: [{ packages: ['a', 'b', 'x', 'y'], added: [{ from: 'a', to: 'x' }] }], gone: [] });
  });

  it('names every import that closed a cycle, by the package that takes and then by the one taken', () => {
    const closed = mapped({ z: ['y', 'x'], y: ['z'], x: ['z'] });
    const added = [{ from: 'x', to: 'z' }, { from: 'z', to: 'x' }, { from: 'z', to: 'y' }];
    expect(cycleMoves(mapped({ x: [], z: [], y: ['z'] }), closed)).toEqual({ now: [{ packages: ['x', 'y', 'z'], added }], gone: [] });
  });

  it('says nothing of a cycle that only lost a package', () => {
    const narrower = mapped({ core: ['helper'], helper: ['core'], feature: ['helper'], app: ['feature'] });
    expect(cycleMoves(CYCLE, narrower)).toEqual({ now: [], gone: [] });
  });
});
