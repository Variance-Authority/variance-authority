import type { FullProject } from '@playwright/test/reporter';
import { describe, expect, it } from 'vitest';
import { leftOut } from './left-out.js';
import { configuredProjects } from './playwright-answers.js';

const project = (name: string, own: Partial<FullProject> = {}) =>
  ({ name, testDir: '/repository/tests', testMatch: '**/*.spec.ts', testIgnore: [], grep: /.*/, grepInvert: null, ...own }) as FullProject;

/** Which projects a run of `cart.spec.ts` in `ran` left out, of `configured`, where the run saw its tests or could not. */
function missing(configured: readonly FullProject[], ran: readonly string[], titles?: readonly string[]) {
  return leftOut(configuredProjects(configured), new Map([
    ['tests/cart.spec.ts', { file: '/repository/tests/cart.spec.ts', projects: new Set(ran), ...(titles === undefined ? {} : { titles }) }],
  ])).get('tests/cart.spec.ts');
}

const tagged = (...tags: readonly string[]) => ['cart.spec.ts', 'adds', ...tags].join(' ');

describe('the projects a run left out of a file', () => {
  it.each([
    ['none, when every project ran it', [project('desktop'), project('mobile')], ['desktop', 'mobile'], undefined],
    ['the configured one that did not run', [project('desktop'), project('mobile')], ['desktop'], ['mobile']],
    ['none under another directory', [project('desktop'), project('mobile', { testDir: '/repository/tests/cart' })], ['desktop'], undefined],
    ['none that matches other files', [project('desktop'), project('setup', { testMatch: /.*\.setup\.ts/ })], ['desktop'], undefined],
    ['none that ignores the file', [project('desktop'), project('mobile', { testIgnore: '**/cart.spec.ts' })], ['desktop'], undefined],
  ] as const)('are %s', (_, configured, ran, expected) => {
    expect(missing(configured, ran)).toEqual(expected);
  });

  it('are only those whose own `grep` takes a test of the file', () => {
    const configured = [project('desktop'), project('smoke', { grep: /@smoke/ })];

    expect(missing(configured, ['desktop'], [tagged()])).toBeUndefined();
    expect(missing(configured, ['desktop'], [tagged(), tagged('@smoke')])).toEqual(['smoke']);
    // A worker sees no other test of the file, so it cannot say that `smoke` has none.
    expect(missing(configured, ['desktop'])).toEqual(['smoke']);
  });
});
