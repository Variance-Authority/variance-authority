import { describe, expect, it } from 'vitest';
import storyEvidence from './story-evidence.cjs';

describe('the evidence after a story fills', () => {
  function recording() {
    const evidence = storyEvidence.createEvidence(value => Array.isArray(value) ? value.length : 0);
    evidence.register(10, [0, 1, 1, 3]);
    evidence.use('case');
    return evidence;
  }

  it('keeps calls made directly by the runner, once per read', () => {
    const evidence = recording();
    for (let call = 0; call < 2; call += 1) {
      evidence.visit(11);
      evidence.visit(12);
      evidence.returned(11);
    }
    const edge = { caller: 0, callee: 11, calling: 1, calls: 2, visits: 4, repeated: [2, 4] };
    expect(evidence.read('case')?.amplifiers).toEqual([edge]);
    expect(evidence.read('case')?.amplifiers).toEqual([edge]);
  });

  it('includes the unscoped teardown immediately following a case', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.returned(11);
    evidence.use('');
    evidence.visit(13);
    evidence.returned(13);
    expect(evidence.read('case')).toMatchObject({
      counts: [[11, 1], [13, 1]],
      amplifiers: [{ callee: 11, calls: 1 }, { callee: 13, calls: 1 }],
    });
  });

  it('starts teardown with a fresh stack if a case call had no return marker', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.returned(11);
    evidence.visit(11);
    evidence.visit(13);
    evidence.returned(13);
    evidence.use('');
    evidence.visit(13);
    evidence.returned(13);
    expect(evidence.read('case')?.amplifiers).toMatchObject([
      { caller: 0, callee: 13, single: 1 },
    ]);
  });

  it('withholds call evidence if a return can belong to either recursive frame', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.handed(11, 'list', [[1, 2]]);
    evidence.visit(11);
    evidence.handed(11, 'list', [[1]]);
    evidence.visit(12);
    evidence.returned(11);
    evidence.use('');
    expect(evidence.read('case')).toEqual({
      counts: [[11, 2], [12, 1]], amplifiers: undefined, growth: undefined, growthCapped: false,
    });
  });

  it('keeps region counts when an unfinished call prevents a complete call summary', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.visit(13);
    evidence.returned(13);
    expect(evidence.read('case')).toEqual({
      counts: [[11, 1], [13, 1]], amplifiers: undefined, growth: undefined, growthCapped: false,
    });
  });

  it('keeps the parameter that contributed each observation at the same length', () => {
    const evidence = recording();
    for (const [left, right, visits] of [[[1], [], 1], [[], [1], 3]] as const) {
      evidence.visit(11);
      evidence.handed(11, 'left,right', [left, right]);
      for (let at = 0; at < visits; at += 1) evidence.visit(12);
      evidence.returned(11);
    }
    expect(evidence.read('case')?.growth).toEqual([
      { entry: 11, list: { name: 'left', length: 1 }, regions: new Map([[12, 1]]) },
      { entry: 11, list: { name: 'right', length: 1 }, regions: new Map([[12, 3]]) },
    ]);
  });

  it('charges nested calls of the same function to the measured outer call', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.handed(11, 'list', [[1, 2]]);
    evidence.visit(12);
    evidence.visit(11);
    evidence.visit(12);
    evidence.returned(11);
    evidence.visit(12);
    evidence.returned(11);
    expect(evidence.read('case')?.growth).toEqual([
      { entry: 11, list: { name: 'list', length: 2 }, regions: new Map([[12, 3], [11, 1]]) },
    ]);
  });

  it('keeps counts and call evidence when one function receives too many lengths to compare', () => {
    const evidence = recording();
    const list: number[] = [];
    for (let at = 0; at < 33; at += 1) {
      list.push(at);
      evidence.visit(11);
      evidence.handed(11, 'list', [list]);
      evidence.visit(12);
      evidence.returned(11);
    }
    evidence.visit(13);
    evidence.handed(13, 'items', [[1, 2]]);
    evidence.returned(13);
    expect(evidence.read('case')).toMatchObject({
      counts: [[11, 33], [12, 33], [13, 1]],
      amplifiers: [{ callee: 11, calls: 33 }, { callee: 13, calls: 1 }],
      growth: [{ entry: 13, list: { name: 'items', length: 2 } }],
      growthCapped: true,
    });
  });
});
