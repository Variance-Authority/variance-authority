import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { probeRuntime } from '../instrument/index.js';
import caseOwner from './case-owner.cjs';
import journals from './journal-format.cjs';

/**
 * How the scoped collector writes the attempts of a case its runner retried:
 * each settling ends an attempt, and work a settled attempt left running
 * settles nothing. Built, as a worker loads it.
 */
const collectors = createRequire(import.meta.url)(
  '../../dist/test-selection/collectors.cjs',
) as typeof import('./collectors.cjs');

type Probe = (ordinal: number) => void;
type Scope = { enter<Result>(key: string, body: () => Result): Result };

const CASE_SCOPE = Symbol.for('variance-authority.test-selection.cases');
const FILE = 'file.test.js';

describe('the attempts of a case', () => {
  it('settles a case once, however much of its work outlives it, so a retry is told by a second settling alone', async () => {
    const holder: Record<PropertyKey, unknown> = {};
    const collector = collectors.scoped(holder, true);
    const scope = holder[CASE_SCOPE] as Scope;
    const probe = new Function('globalThis', `${probeRuntime('m', 4)}__vaE();return __va;`)(holder) as Probe;
    let release!: () => void;
    const after = new Promise<void>((settle) => { release = settle; });
    let late: Promise<void> | undefined;
    await scope.enter(caseOwner.packCase(FILE, 'leaves work', '0'), async () => {
      probe(1);
      late = after.then(() => probe(2));
    });
    release();
    await late;

    const frames = journals.unpackFrames(journals.packFrames(collector.finish(FILE).frames ?? []));
    const settled = frames.map((frame) => caseOwner.unpackCase(journals.decodeJournal(frame).testFile))
      .filter((unpacked) => unpacked.name !== '')
      .map((unpacked) => [unpacked.name, unpacked.stopped]);

    expect(settled).toEqual([['leaves work', false], ['leaves work', undefined]]);
  });

  /** Two attempts of one case whose first leaves work behind, released by `late` before or while the second runs; each frame as its case's name and how it settled. */
  async function retriedWithLateWork(late: 'before' | 'during'): Promise<(string | boolean | undefined)[][]> {
    const holder: Record<PropertyKey, unknown> = {};
    const collector = collectors.scoped(holder, true);
    const scope = holder[CASE_SCOPE] as Scope;
    const probe = new Function('globalThis', `${probeRuntime('m', 4)}__vaE();return __va;`)(holder) as Probe;
    let release!: () => void;
    const after = new Promise<void>((settle) => { release = settle; });
    let left: Promise<void> | undefined;
    await expect(scope.enter(caseOwner.packCase(FILE, 'retried', '0'), async () => {
      probe(1);
      left = after.then(() => probe(2));
      throw new Error('first attempt');
    })).rejects.toThrow('first attempt');
    if (late === 'before') { release(); await left; }
    await scope.enter(caseOwner.packCase(FILE, 'retried', '0'), async () => {
      if (late === 'during') { release(); await left; }
      probe(3);
    });
    return journals.unpackFrames(journals.packFrames(collector.finish(FILE).frames ?? []))
      .map((frame) => caseOwner.unpackCase(journals.decodeJournal(frame).testFile))
      .filter((unpacked) => unpacked.name !== '')
      .map((unpacked) => [unpacked.name, unpacked.stopped]);
  }

  it('writes the work an attempt left behind before its retry, unsettled, so the retry settles on its own', async () => {
    expect(await retriedWithLateWork('before')).toEqual([['retried', true], ['retried', undefined], ['retried', false]]);
  });

  it('keeps the settling of a retry while the attempt before it still works, writing that work before the retry', async () => {
    expect(await retriedWithLateWork('during')).toEqual([['retried', true], ['retried', undefined], ['retried', false]]);
  });
});
