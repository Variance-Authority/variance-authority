import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The edit loop answers in seconds: it runs the changed files' own tests, then
 * the tests entering the changed regions they left, as many as fit in
 * `VARIANCE_AUTHORITY_BUDGET` seconds of recorded test time, 15 unless an
 * outer value says otherwise. Widening by hops is the caller's decision, asked
 * the way a leg's note says to ask, with `VARIANCE_AUTHORITY_AT_DISTANCE`;
 * neither the loop nor the near wave sets a leg of its own.
 *
 * An argument goes to the runner, which runs a file or a filter it is given
 * and refuses a flag it does not take, rather than to the step after it, which
 * read none.
 *
 * Lint is the loop's first step and the same command the near wave starts
 * with, so a lint failure reaches the edit that made it and near finds no other.
 */

const steps = (line: string) => line.split('&&').map((step) => step.trim());
const VITEST = /\bvitest run\b/;

describe('the edit loop', () => {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;

  it('runs within 15 s of recorded test time unless an outer VARIANCE_AUTHORITY_BUDGET says otherwise', () => {
    expect(scripts['test:loop']).toContain('VARIANCE_AUTHORITY_BUDGET=${VARIANCE_AUTHORITY_BUDGET:-15}');
  });

  it('widens by hops only when the caller asks a leg', () => {
    expect(scripts['test:loop']).not.toMatch(/VARIANCE_AUTHORITY_AT_DISTANCE=\S/);
  });

  it('selects as a local seam, which a doubt never widens, and the gate does not', () => {
    expect(scripts['test:loop']).toContain('VARIANCE_AUTHORITY_LOCAL=1');
    expect(scripts['verify:near']).toContain('VARIANCE_AUTHORITY_LOCAL=1');
    expect(readFileSync('.github/workflows/check.yml', 'utf8')).not.toContain('VARIANCE_AUTHORITY_LOCAL');
  });

  it('hands its arguments to the runner', () => {
    expect(steps(scripts['test:loop']!).find((step) => VITEST.test(step))).toContain('"$@"');
  });

  it('starts with the repository\'s lint, as the near wave does', () => {
    expect(steps(scripts['test:loop']!)[0]).toBe(scripts.lint);
    expect(steps(scripts['verify:near']!)[0]).toBe(scripts.lint);
  });
});

describe('the near wave', () => {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;

  it('runs within 60 s of recorded test time across its slices, so a push never waits on minutes of tests', () => {
    // Set flat: the wave a push waits on is not widened by an outer value. Each slice is its own runner with its own
    // budget, so the 60 s is shared out evenly among the slices `yarn test` runs.
    const slices = scripts.test!.split(' && ').length;
    expect(scripts['verify:near']).toMatch(new RegExp(` VARIANCE_AUTHORITY_BUDGET=${60 / slices} `, 'u'));
  });

  it('widens past the own tests by what they left unentered, not by a count of hops', () => {
    expect(scripts['verify:near']).not.toMatch(/VARIANCE_AUTHORITY_AT_DISTANCE=\S/);
  });
});
