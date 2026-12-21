import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { instrument } from './index.js';
import probeLog from './probe-log.cjs';
import probeSet from './probe-set.cjs';

const { default: storyTap } = (await import('../../dist/instrument/story-tap.cjs')) as {
  default: typeof import('./story-tap.cjs');
};
const { default: storyEvidence } = (await import('../../dist/instrument/story-evidence.cjs')) as {
  default: typeof import('./story-evidence.cjs');
};

describe('call evidence on the tap', () => {
  it('keeps the active call’s array length when a module calls it again while evaluating', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, 4, false, storyEvidence.createEvidence());
    const context = createContext({ __VA__: tap.root, evaluate: () => runInContext(nested, context) });
    const nested = `(function () { ${instrument('scan(new Array(64), false);', 'nested.js')!.code} })()`;
    const outer = instrument(`
      function scan(list, load) {
        if (load) evaluate();
        let count = 0;
        for (const value of list) count += Number(value);
        return count;
      }
    `, 'outer.js')!;
    runInContext(outer.code, context);
    tap.reset();

    expect(runInContext('scan([1, 2], true)', context)).toBe(3);
    const tape = tap.read();
    expect(tape.visits).toBeGreaterThan(tape.taped);
    expect(tape.evidence?.('case')?.growth).toMatchObject([{ list: { name: 'list', length: 2 } }]);
  });

  it('leaves the function result intact when an array check throws', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, 4, false, storyEvidence.createEvidence());
    const context = createContext({ __VA__: tap.root });
    const module = instrument('function cart(value) { return value - 4; }', 'fixture.js')!;
    runInContext(module.code, context);
    tap.reset();

    const isArray = Array.isArray;
    let result: unknown;
    try {
      Array.isArray = () => { throw new Error('test mock'); };
      result = runInContext('cart(5)', context);
    } finally {
      Array.isArray = isArray;
    }
    expect(result).toBe(1);
  });
});
