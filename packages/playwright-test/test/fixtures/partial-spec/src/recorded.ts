import { readFileSync } from 'node:fs';
import { test as base } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { moduleId } from '@variance-authority/sense/journal';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';

export const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

/** A test in a worker of its own: Playwright runs it after every `test` of the run, whichever spec each is in. */
export const later = test.extend<object, { readonly later: boolean }>({
  // eslint-disable-next-line no-empty-pattern
  later: [async ({}, use) => { await use(true); }, { scope: 'worker' }],
});

/** A page whose collector reports one crossing of `src/<module>.ts`, the way an instrumented build's would, naming the text on disk. */
export function entering(module: 'adding' | 'removing'): string {
  const id = moduleId(
    `packages/playwright-test/test/fixtures/partial-spec/src/${module}.ts`,
    readFileSync(new URL(`./${module}.ts`, import.meta.url), 'utf8'),
  );
  return `<script>globalThis.__variance_authority_execution__ = {
    drain: () => ({ instrumentation: '${INSTRUMENTATION_ID}', modules: [{ id: '${id}', hits: [0], shared: [] }] }),
  };</script>`;
}
