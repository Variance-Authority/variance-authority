import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INVENTORY } from './inventory.js';
import { layOut, read, record, type Read } from './record.js';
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
