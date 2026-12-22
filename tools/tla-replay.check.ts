import { describe, expect, it } from 'vitest';
import { compared, distinct, type Observed } from './tla-replay.js';

const answers = { ran: ['b', 'a'], verdict: { refused: false } };

describe('what a replay observes', () => {
  it('is every answer of the case', () => {
    expect(() => compared({ ran: ['b', 'a'], verdict: { refused: false } }, answers)).not.toThrow();
  });

  it.each([
    ['leaves an answer out', { ran: ['b', 'a'] }],
    ['leaves out part of an answer', { ran: ['b', 'a'], verdict: {} }],
    ['has no value for an answer', { ran: ['b', 'a'], verdict: undefined }],
    ['differs from an answer', { ran: ['b'], verdict: { refused: false } }],
    ['has a sequence in another order', { ran: ['a', 'b'], verdict: { refused: false } }],
    ['has what the model does not answer', { ran: ['b', 'a'], verdict: { refused: false }, code: 1 }],
  ])('is refused when it %s', (_, observed) => {
    expect(() => compared(observed, answers)).toThrow();
  });

  it('is compared without order where it is a set', () => {
    expect(() => compared({ ran: new Set(['a', 'b']), verdict: { refused: false } }, answers)).not.toThrow();
    expect(() => compared({ ran: new Set(['a']), verdict: { refused: false } }, answers)).toThrow();
    expect(() => compared({ ran: new Set(['a', 'b', 'c']), verdict: { refused: false } }, answers)).toThrow();
  });

  it('is not a set when the code named a member twice', () => {
    expect(distinct(['b', 'a'])).toEqual(new Set(['a', 'b']));
    expect(() => distinct(['a', 'b', 'a'])).toThrow();
  });

  it('is compared case by case where one history answers several', () => {
    const cases = [{ ran: ['b', 'a'] }, { ran: ['c'] }];
    expect(() => compared([{ ran: new Set(['a', 'b']) }, { ran: ['c'] }], cases)).not.toThrow();
    expect(() => compared([{ ran: ['c'] }, { ran: new Set(['a', 'b']) }], cases)).toThrow();
  });

  it('is not compiled without an answer', () => {
    // @ts-expect-error -- the case answers `verdict` too
    const partial: Observed<typeof answers> = { ran: ['b'] };
    expect(partial).not.toHaveProperty('verdict');
  });
});
