import type { RunReport } from '@variance-authority/report';
import { emptyReport } from './mainline-fixture.js';

/** A run at `commit` that drew one component in one subject. */
export function reportOf(commit: string): RunReport {
  return {
    ...emptyReport(commit),
    composition: {
      subjects: ['page/footer'],
      components: [{
        component: 'TodoFooter',
        subjects: ['page/footer'],
        instances: 1,
        examples: ['page/footer'],
        within: [],
        createdBy: [],
        renders: [],
        tokens: [],
        variants: 1,
        renderings: 1,
      }],
    },
    lexicon: {
      version: 1,
      fields: ['components'],
      subjects: [{ subject: 'page/footer', boundaries: 1, terms: { components: ['TodoFooter'] } }],
    },
  } as unknown as RunReport;
}
