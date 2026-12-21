import { describe, expect, it } from 'vitest';

const { default: storyEvidence } = (await import('../../dist/instrument/story-evidence.cjs')) as {
  default: typeof import('./story-evidence.cjs');
};

describe('the evidence after a story fills', () => {
  function recording() {
    const evidence = storyEvidence.createEvidence();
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
    const edge = { caller: null, callee: 11, calling: 1, calls: 2, visits: 4, evidence: { sampled: [2, 4], growing: false }, through: null };
    expect(evidence.read('case')?.amplifiers).toEqual([edge]);
    expect(evidence.read('case')?.amplifiers).toEqual([edge]);
  });

  it('uses the amplifier ramp detector for an uneven rising run', () => {
    const evidence = recording();
    for (const cost of [1, 2, 3, 4, 6, 7, 8, 9]) {
      evidence.visit(11);
      for (let at = 1; at < cost; at += 1) evidence.visit(12);
      evidence.returned(11);
    }
    expect(evidence.read('case')?.amplifiers).toMatchObject([
      { callee: 11, evidence: { sampled: [8, 40], growing: true } },
    ]);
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
      { caller: null, callee: 13, evidence: { sampled: [1, 1] } },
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
      counts: [[11, 2], [12, 1]], amplifiers: undefined, growth: undefined, growthPartial: false,
    });
  });

  it('keeps region counts when an unfinished call prevents a complete call summary', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.visit(13);
    evidence.returned(13);
    expect(evidence.read('case')).toEqual({
      counts: [[11, 1], [13, 1]], amplifiers: undefined, growth: undefined, growthPartial: false,
    });
  });

  it('keeps counting after too many callback entries without matching returns', () => {
    const evidence = recording();
    evidence.visit(11);
    for (let call = 0; call < 2048; call += 1) evidence.visit(13);
    evidence.returned(11);
    expect(evidence.read('case')).toMatchObject({
      counts: [[11, 1], [13, 2048]], amplifiers: undefined, growth: undefined,
    });

    evidence.use('next case');
    evidence.visit(11);
    evidence.returned(11);
    expect(evidence.read('next case')?.amplifiers).toMatchObject([{ callee: 11, calls: 1 }]);
  });

  it('reports incomplete call evidence when one call in a run unwinds', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.visit(13);
    evidence.visit(12);
    for (let call = 0; call < 32; call += 1) {
      evidence.visit(13);
      evidence.returned(13);
    }
    evidence.returned(11);
    expect(evidence.read('case')).toMatchObject({
      counts: [[11, 1], [12, 1], [13, 33]],
      amplifiers: [{ callee: 11, calls: 1 }],
      amplifierRunsOmitted: true,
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

  it('leaves a function to the ordered reader when a later call at the same length threw', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.handed(11, 'list', [[1, 2]]);
    evidence.visit(12);
    evidence.returned(11);
    evidence.visit(11);
    evidence.handed(11, 'list', [[1, 2]]);
    evidence.visit(12);
    evidence.use('');
    expect(evidence.read('case')).toMatchObject({ growth: [], growthPartial: true });
  });

  it('keeps completed measurements at other lengths when one call threw', () => {
    const evidence = recording();
    evidence.visit(11);
    evidence.handed(11, 'list', [[1, 2, 3]]);
    evidence.visit(12);
    evidence.returned(11);
    evidence.visit(11);
    evidence.handed(11, 'list', [[1, 2]]);
    evidence.visit(12);
    evidence.use('');
    expect(evidence.read('case')).toMatchObject({
      growth: [{ entry: 11, list: { name: 'list', length: 3 }, regions: new Map([[12, 1]]) }],
      growthPartial: true,
    });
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
      growthPartial: true,
    });
  });
});
