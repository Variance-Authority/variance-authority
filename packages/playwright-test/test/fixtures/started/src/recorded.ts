import { readFileSync } from 'node:fs';
import { test as base } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { moduleId } from '@variance-authority/sense/journal';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';

export const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

const id = moduleId(
  'packages/playwright-test/test/fixtures/started/src/adding.ts',
  readFileSync(new URL('./adding.ts', import.meta.url), 'utf8'),
);

/** A page whose collector reports one crossing of `src/adding.ts`, the way an instrumented build's would. */
export const REPORTING = `<main>adding</main><script>globalThis.__variance_authority_execution__ = {
  drain: () => ({ instrumentation: '${INSTRUMENTATION_ID}', modules: [{ id: '${id}', hits: [0], shared: [] }] }),
};</script>`;
