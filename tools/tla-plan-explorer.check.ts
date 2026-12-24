import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { casesFrom } from './tla-plan-explorer.mjs';

/** A row as TLC prints it: a TLA+ string holding the JSON of one case. */
const printed = (...rows: object[]) => ['Model checking completed.', ...rows.map((row) => JSON.stringify(`VARIANCE_TEST_PLAN ${JSON.stringify(row)}`))].join('\n');

const one = { question: { scenario: 'b' }, answers: { ran: ['x'] } };
const other = { question: { scenario: 'a' }, answers: { ran: ['y'] } };

describe('the cases a model exports', () => {
  it('are sorted by what they ask', () => {
    expect(JSON.parse(String(casesFrom(printed(one, other), 'plan', 2)))).toEqual([other, one]);
  });

  it.each([
    ['a field that is neither', { ...one, left: ['y'] }],
    ['no answers', { question: one.question }],
    ['answers that are empty', { ...one, answers: {} }],
    ['no question', { answers: one.answers }],
    ['a question TLA+ wrote as a sequence', { ...one, question: [] }],
  ])('are refused with %s', (_, row) => {
    expect(() => casesFrom(printed(row), 'plan', 1)).toThrow('plan: a case is [question |-> [...], answers |-> [...]] and nothing else');
  });
});

describe('the checker the shipped skill installs', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

  it('is the one the plans here are checked with', () => {
    const { url, sha256 } = JSON.parse(read('./tla-toolchain.json')) as { url: string; sha256: string };
    const page = read('../packages/cli/skills/variance-testing/references/tla.md');
    expect(page).toContain(`${url}\n`);
    expect(page).toContain(`"${sha256}  tla2tools.jar"`);
  });
});
