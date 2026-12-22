import type { FullProject, Suite, TestCase } from '@playwright/test/reporter';
import { describe, expect, it } from 'vitest';
import { reachedOf, reportedTests, takes } from './reached.js';

const desktop = { name: 'desktop', grep: /.*/, grepInvert: null } as FullProject;
const mobile = { ...desktop, name: 'mobile' };
const smoke = { ...desktop, name: 'smoke', grep: /@smoke/ };

const passed = (name: string, project: FullProject, tags: readonly string[] = []) => ({
  id: `${project.name}-${name}`, title: name, annotations: [], tags, expectedStatus: 'passed',
  location: { file: '/repository/tests/cart.spec.ts', line: 1, column: 1 },
  titlePath: () => ['', project.name, 'cart.spec.ts', name],
  parent: { project: () => project },
  results: [{ retry: 0, status: 'passed' }],
}) as unknown as TestCase;

/** How many tests of the spec a run of `tests` reached, with evidence of all but `lost`. */
const reached = (tests: readonly TestCase[], lost?: string) => reachedOf(reportedTests(
  '/repository',
  { allTests: () => tests } as unknown as Suite,
  new Set(tests.filter((test) => test.id !== lost).map((test) => `${test.id}#0`)),
), takes).get('tests/cart.spec.ts');

describe('how many tests of a spec a run reached', () => {
  it('counts a test two projects ran once', () => {
    expect(reached([passed('adds', desktop), passed('adds', mobile)])).toBe(1);
  });

  it('is what the project that ran the fewest did, under `--last-failed`', () => {
    expect(reached([passed('adds', desktop), passed('removes', desktop), passed('removes', mobile)])).toBe(1);
    // Neither ran the two, though the run as a whole did.
    expect(reached([passed('adds', desktop), passed('removes', mobile)])).toBe(1);
  });

  it('does not count short for a project whose own `grep` takes part of the spec', () => {
    expect(reached([passed('adds', desktop, ['@smoke']), passed('removes', desktop), passed('adds', smoke, ['@smoke'])])).toBe(2);
  });

  it('counts short for a project that ran fewer than its own `grep` takes', () => {
    const [one, other] = [desktop, mobile].map((project) => ({ ...project, grepInvert: /@quarantine/ })) as [FullProject, FullProject];

    // `--last-failed` ran one test of each: a filter both projects share hides neither gap.
    expect(reached([passed('adds', one), passed('removes', other)])).toBe(1);
  });

  it('asks of a `grep` what Playwright does, from the project name to the tags, however often it asks', () => {
    // A `g` pattern remembers where it last matched, and would miss every other time.
    const named = { ...desktop, name: 'named', grep: /^named cart\.spec\.ts (adds|removes) @fast$/g };

    expect(reached([passed('adds', desktop, ['@fast']), passed('removes', desktop, ['@fast']), passed('adds', named, ['@fast'])])).toBe(1);
  });

  it('has no count when a test that passed was never handed over', () => {
    expect(reached([passed('adds', desktop), passed('removes', desktop)], 'desktop-adds')).toBeUndefined();
  });
});
