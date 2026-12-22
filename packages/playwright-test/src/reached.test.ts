import type { FullProject, Suite, TestCase } from '@playwright/test/reporter';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { reportedTests, takes } from './playwright-answers.js';
import { reachedOf, settled } from './reached.js';

const desktop = { name: 'desktop', grep: /.*/, grepInvert: null } as FullProject;
const mobile = { ...desktop, name: 'mobile' };
const smoke = { ...desktop, name: 'smoke', grep: /@smoke/ };

// Playwright's own suites: what a `grep` reads of a test is theirs to spell.
const playwright = createRequire(createRequire(import.meta.url).resolve('@playwright/test/package.json'));
const { Suite: OwnSuite, TestCase: OwnTestCase } = (playwright('playwright/lib/common') as { test: Record<string, new (...from: unknown[]) => any> }).test;

/** A test of `project` that passed, in a `describe` of `group`'s tags when there is one. */
const passed = (name: string, project: FullProject, tags: readonly string[] = [], group?: readonly string[]) => {
  const [root, own, file] = [['', 'root'], [project.name, 'project'], ['cart.spec.ts', 'file']].map((from) => new OwnSuite!(...from));
  root._addSuite(own);
  own._addSuite(file);
  own._fullProject = { project };
  let holder = file;
  if (group !== undefined) {
    holder = new OwnSuite!('checkout', 'describe');
    holder._tags = group;
    file._addSuite(holder);
  }
  const test = new OwnTestCase!(name, () => {}, {}, { file: '/repository/tests/cart.spec.ts', line: 1, column: 1 });
  holder._addTest(test);
  return Object.assign(test, { id: `${project.name}-${name}`, _tags: tags, results: [{ retry: 0, status: 'passed' }] }) as TestCase;
};

/** How many tests of the spec a run of `tests` reached, with evidence of all but `lost`. */
const reached = (tests: readonly TestCase[], lost?: string) => reachedOf(reportedTests(
  '/repository',
  { allTests: () => tests } as unknown as Suite,
  new Set(tests.filter((test) => test.id !== lost).map((test) => `${test.id}#0`)),
  settled,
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

  it('reads a `describe`\'s tags where Playwright puts them, before the test\'s own title', () => {
    const checkout = { ...desktop, name: 'smoke', grep: /@smoke (adds|removes)/ };

    expect(reached([
      passed('adds', desktop, [], ['@smoke']), passed('removes', desktop, [], ['@smoke']), passed('adds', checkout, [], ['@smoke']),
    ])).toBe(1);
  });

  it('counts short where Playwright does not say what a `grep` reads', () => {
    const unsaid = (test: TestCase) => Object.assign(test, { _grepTitleWithTags: undefined });

    expect(reached([unsaid(passed('adds', desktop)), unsaid(passed('removes', desktop)), unsaid(passed('adds', smoke, ['@smoke']))])).toBe(1);
  });

  it('counts short where Playwright spells that title from something other than the project and the file', () => {
    // Cut at the length of what should come first, these would lose their tag, and `smoke` would seem not to take them.
    const respelled = (test: TestCase) => Object.assign(test, { _grepTitleWithTags: () => `@smoke ${test.title}` });

    expect(reached([respelled(passed('adds', desktop)), respelled(passed('removes', desktop)), respelled(passed('adds', smoke))])).toBe(1);
  });

  it('has no count when a test that passed was never handed over', () => {
    expect(reached([passed('adds', desktop), passed('removes', desktop)], 'desktop-adds')).toBeUndefined();
  });
});
