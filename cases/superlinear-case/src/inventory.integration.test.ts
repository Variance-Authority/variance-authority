import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INVENTORY } from './inventory.js';
import { layOut, read, record, type Read } from './record.js';
import { exponent, judge, score, SIGNALS, type Judged } from './score.js';

const sizeOf = (name: string) => Number(name.slice('n '.length));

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

  it.each(INVENTORY.map((one) => [one.id, one] as const))('%s: every mark is labelled, and each signal marks what its table says', (id) => {
    expect(judged[id]!.unlabelled).toEqual([]);
    expect(judged[id]!.differs).toEqual([]);
  });

  it('reports precision and recall per signal, and the slope of each case', () => {
    const scored = score(INVENTORY, judged);
    const percent = (value: number | undefined) => (value === undefined ? '—' : `${Math.round(value * 100)}%`);
    const rows = SIGNALS.map((signal) => {
      const { real, falseMarks, found, missed, precision, recall } = scored[signal];
      return `${signal.padEnd(22)} precision ${percent(precision).padStart(4)} (${real} real, ${falseMarks} false)  recall ${percent(recall).padStart(4)} (${found} of ${found + missed} cases)`;
    });
    const slopes = INVENTORY.map((one) => {
      const readings = Object.entries(reads[one.id]!.visits).map(([name, visits]) => ({ size: sizeOf(name), visits }));
      return `${one.id.padEnd(20)} ${exponent(readings)?.toFixed(2) ?? '—'}`;
    });
    console.log(['superlinear inventory', ...rows, '', 'slope of the visits over the last doubling', ...slopes].join('\n'));
    for (const signal of SIGNALS) expect(scored[signal].found + scored[signal].missed).toBe(INVENTORY.filter((one) => one.labels.some((label) => label.real)).length);
  });
});
