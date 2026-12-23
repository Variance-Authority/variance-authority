import type { FullProject } from '@playwright/test/reporter';
import { describe, expect, it } from 'vitest';
import { takes } from './playwright-answers.js';
import { landedRun } from './whole-specs.js';

const project = (name: string, own: Partial<FullProject> = {}) => ({ name, grep: /.*/, grepInvert: null, ...own }) as FullProject;
const [desktop, mobile] = [project('desktop'), project('mobile')];

/** Which projects a run of `cart.spec.ts` in `ran` left out, of `configured`, where the run saw its tests or could not. */
const missing = (configured: readonly FullProject[], ran: readonly FullProject[], titles: readonly (string | undefined)[] = [undefined]) =>
  landedRun(
    { subjects: [], declared: {} },
    ran.flatMap((own) => titles.map((title) => ({ owner: 'tests/cart.spec.ts', name: 'adds', project: own, title, settled: true }))),
    configured,
    takes,
  ).leftOut?.get('tests/cart.spec.ts');

const tagged = (...tags: readonly string[]) => ['cart.spec.ts', 'adds', ...tags].join(' ');

describe('the projects a run left out of a file', () => {
  it('are none when every project ran it', () => {
    expect(missing([desktop, mobile], [desktop, mobile])).toBeUndefined();
  });

  it('are the configured ones that did not run it', () => {
    expect(missing([desktop, mobile], [desktop])).toEqual(['mobile']);
  });

  it('are only those whose own `grep` takes a test of the file', () => {
    const configured = [desktop, project('smoke', { grep: /@smoke/ })];

    expect(missing(configured, [desktop], [tagged()])).toBeUndefined();
    expect(missing(configured, [desktop], [tagged(), tagged('@smoke')])).toEqual(['smoke']);
    // A worker sees no other test of the file, so it cannot say that `smoke` has none.
    expect(missing(configured, [desktop])).toEqual(['smoke']);
  });
});
