import { describe, expect, it } from 'vitest';
import { UNATTRIBUTED } from '@variance-authority/core/attribute';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { indexOf } from './affected.js';
import type { Collected, Plan } from './collector.js';
import { collectorOf, configOf, documentFor, runWith, storeAnswering, whiteBaselineOf } from './run-fixture.js';

const SUBJECT = 'fixture:a';
const PLAN: Plan = {
  subjects: [{ subject: { id: SUBJECT, kind: 'fixture' } }],
  notObserved: [],
  warnings: [],
};

/** A run narrowed by an edit of `Button`, over a baseline that recorded `names`. */
async function narrowed(names: readonly string[]) {
  const baseline = whiteBaselineOf(documentFor(SUBJECT));
  const { report } = await runWith(
    configOf({ source: { dirs: ['src'], relations: true } }),
    collectorOf(PLAN, (subject): Collected => ({ ok: true, document: documentFor(subject.subject.id) })),
    storeAnswering({
      ...baseline,
      raster: {
        ...baseline.raster,
        components: names.map((component) => ({ component, instances: 1, structure: 'v1:s' })),
      },
    }),
    {
      since: { ref: 'origin/main', changed: ['src/Button.tsx'] },
      scanSource: async () => indexOf(new Map([['src/Button.tsx', 'export function Button() { return null }']])),
      scanRelations: async () => relationsOfFiles([{ file: 'src/Button.tsx', declares: ['Button'] }]),
    },
  );
  return { observed: report.observations.map(({ subject }) => subject), row: report.reach?.subjects?.[SUBJECT] };
}

describe('a subject whose baseline names no component', () => {
  it.each([
    ['only nodes no component owns', [UNATTRIBUTED]],
    ['an empty list', []],
  ])('is observed, and its reach is unknown, when the baseline holds %s', async (_, names) => {
    expect(await narrowed(names)).toEqual({ observed: [SUBJECT], row: undefined });
  });

  it('is skipped, and reported as not reached, once the baseline names a component the diff misses', async () => {
    expect(await narrowed([UNATTRIBUTED, 'Clock'])).toEqual({
      observed: [],
      row: {
        reached: false,
        through: [],
        because: 'its baseline records 1 component and this diff reaches none of them',
      },
    });
  });
});
