import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INVENTORY } from './inventory.js';
import { amplifiersOf, growthOf, layOut, read, record, type Read } from './record.js';
import { exponent, judge, score, SIGNALS, sizeOf, type Judged } from './score.js';

describe('the superlinear inventory, recorded and read by every story detector', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'superlinear-')));
  const reads: Record<string, Read> = {};
  const judged: Record<string, Judged> = {};

  beforeAll(() => {
    layOut(root);
    record(root);
    for (const one of INVENTORY) {
      reads[one.id] = read(root, one.scenario);
      judged[one.id] = judge(one, reads[one.id]!.marks);
    }
  }, 600_000);

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const slopeOf = (id: string) => exponent(Object.entries(reads[id]!.visits).map(([name, visits]) => ({ size: sizeOf(name), visits })));

  it.each(INVENTORY.map((one) => [one.id, one] as const))('%s: every mark is labelled, and each signal marks what its table says', (id) => {
    expect(judged[id]!.unlabelled).toEqual([]);
    expect(judged[id]!.differs).toEqual([]);
  });

  it.each(INVENTORY.map((one) => [one.id, one] as const))('%s: its test ran at four sizes, and its visits grow as its table says', (id, one) => {
    expect(Object.keys(reads[id]!.visits)).toHaveLength(4);
    const slope = slopeOf(id);
    if (one.slope === 'flat') expect(slope).toBeUndefined();
    else if (one.slope === 'linear') expect(slope).toBeCloseTo(1, 1);
    else expect(slope).toBeGreaterThan(1.2);
  });

  it('reports precision and recall per signal, and the slope of each case', () => {
    const scored = score(INVENTORY, judged);
    const percent = (value: number | undefined) => (value === undefined ? '—' : `${Math.round(value * 100)}%`);
    const rows = SIGNALS.map((signal) => {
      const { real, falseMarks, found, missed, precision, recall } = scored[signal];
      return `${signal.padEnd(22)} precision ${percent(precision).padStart(4)} (${real} real places, ${falseMarks} false)  recall ${percent(recall).padStart(4)} (${found} of ${found + missed} cases)`;
    });
    const slopes = INVENTORY.map((one) => `${one.id.padEnd(20)} ${slopeOf(one.id)?.toFixed(2) ?? '—'}`);
    console.log(['superlinear inventory', ...rows, '', 'slope of the visits over the last doubling', ...slopes].join('\n'));
    for (const signal of SIGNALS) expect(scored[signal].recall).toBeDefined();
  });
});

it('marks React placement after its story tape fills', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'superlinear-overflow-')));
  const scenario = 'react-placement';
  try {
    layOut(root);
    const file = join(root, 'src/scenarios/react-placement.test.js');
    const small = readFileSync(file, 'utf8');
    const large = small.replace('[16, 32, 64, 128]', '[1024, 2048, 4096, 8192]');
    expect(large).not.toBe(small);
    writeFileSync(file, large);
    record(root, scenario);
    expect(amplifiersOf(root, scenario)).toMatchObject({
      stories: 4,
      partial: 0,
      unresolved: 0,
      found: expect.arrayContaining([expect.objectContaining({
        caller: expect.objectContaining({ name: 'recursivelyTraverseMutationEffects' }),
        callee: expect.objectContaining({ name: 'commitMutationEffectsOnFiber' }),
        quadratic: true,
      })]),
    });
    // The placement comparison comes from its calls. Growth separately reads
    // the arrays it can compare and may report functions beyond its length budget.
    expect(growthOf(root, scenario)).toMatchObject({ stories: 4, compared: expect.any(Number) });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 120_000);

it('reads array lengths after the story runs out of notes', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'superlinear-notes-')));
  const scenario = 'handed-after-notes';
  try {
    layOut(root);
    writeFileSync(join(root, 'src/walk-pairs.js'), `
export function warm(value) { return value + 1; }
export function walkPairs(list, deep) {
  let visits = 0;
  if (!deep) return list.length;
  for (const left of list) {
    for (const right of list) {
      visits += Number(left === right);
    }
  }
  return visits;
}
`);
    writeFileSync(join(root, 'src/scenarios', scenario + '.test.js'), `
import { expect, test } from 'vitest';
import { warm, walkPairs } from '../walk-pairs.js';
for (const n of [4, 8, 16, 32]) {
  test('n ' + n, () => {
    const list = Array.from({ length: n }, (_, index) => index);
    expect(walkPairs(list, false)).toBe(n);
    let value = 0;
    for (let turn = 0; turn < 5000; turn++) value = warm(value);
    expect(walkPairs(list, true)).toBe(n);
  });
}
`);
    record(root, scenario);
    expect(growthOf(root, scenario)).toMatchObject({
      partial: 4,
      found: expect.arrayContaining([expect.objectContaining({ name: 'walkPairs' })]),
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 120_000);

it('reports an omitted run and keeps complete runs after story overflow', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'superlinear-unwind-')));
  const scenario = 'unwind-after-overflow';
  try {
    layOut(root);
    writeFileSync(join(root, 'src/scan.js'), `
export function scan(length) {
  if (length === 0) throw new RangeError('zero length');
  let visits = 0;
  for (let at = 0; at < length; at++) visits += at;
  return visits;
}
function step(value) { return value + 1; }
export function caller(calls) {
  try { scan(0); } catch {}
  let visits = 0;
  for (let at = 1; at <= calls; at++) visits += scan(at) + step(at);
  return visits;
}
`);
    writeFileSync(join(root, 'src/scenarios', scenario + '.test.js'), `
import { expect, test } from 'vitest';
import { scan, caller } from '../scan.js';
test('catch then continue', () => {
  expect(scan(17_000_000)).toBeGreaterThan(0);
  expect(caller(32)).toBeGreaterThan(0);
});
`);
    record(root, scenario);
    const amplifiers = amplifiersOf(root, scenario);
    expect(amplifiers).toMatchObject({
      stories: 1, partial: 0, storiesWithOmittedRuns: 1, unresolved: 0,
      found: expect.arrayContaining([expect.objectContaining({
        caller: expect.objectContaining({ name: 'caller' }),
        callee: expect.objectContaining({ name: 'step' }),
        callsPerEntry: [32, 32],
      })]),
    });
    expect(amplifiers.found.some((row) => row.caller?.name === 'caller' && row.callee.name === 'scan')).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 120_000);
