import { describe, expect, it } from 'vitest';
import { casesFrom, modulesRead } from './tla-plan-explorer.mjs';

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

it('reads the models out of what TLC says it parsed, without its own modules and the copied contract', () => {
  const output = ['Parsing file /plans/evidence/Chain.tla', 'Parsing file /run/EvidenceClaims.tla', 'Parsing file /plans/evidence/Fold.tla', 'Semantic processing of module Chain'].join('\n');
  expect(modulesRead(output, '/plans/evidence')).toEqual(['/plans/evidence/Chain.tla', '/plans/evidence/Fold.tla']);
});
