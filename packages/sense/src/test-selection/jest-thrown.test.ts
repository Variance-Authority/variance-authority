import { AssertionError } from 'node:assert';
import { expect, it } from 'vitest';
import { keepThrown } from './jest-thrown.cjs';

type Handler = Parameters<Parameters<typeof keepThrown>[0]>[0];

/** A case that jest-circus charges `thrown` to, ended: what is left on it for the reporter, and what it threw first. */
function ended(thrown: readonly unknown[], rewrite: (held: unknown) => unknown = (held) => held) {
  let handle: Handler | undefined;
  const thrownBy = keepThrown((handler) => (handle = handler));
  const test = { errors: [] as unknown[] };
  handle!({ name: 'test_start', test }, {});
  for (const error of thrown) {
    test.errors.push(error);
    handle!({ name: 'error' }, { currentlyRunningTest: test });
  }
  test.errors = test.errors.map(rewrite);
  handle!({ name: 'test_done', test }, {});
  return { errors: test.errors, first: thrownBy(test) };
}

it('puts the name an error has from its prototype on the copy the reporter gets, and leaves the thrown one as it was', () => {
  const crash = new TypeError('boom');
  const at = new Error('declared here');
  const [held] = ended([[crash, at]]).errors as [[Error, Error]];

  expect(Object.keys(held[0])).toContain('name');
  expect(held[0]).toMatchObject({ name: 'TypeError', message: 'boom', stack: crash.stack });
  expect(held[0]).toBeInstanceOf(TypeError);
  expect(held[1]).toBe(at);
  expect(Object.hasOwn(crash, 'name')).toBe(false);
});

it('names a `node:assert` failure that Jest wrote again as a message alone, and gives it as it was thrown', () => {
  const failure = new AssertionError({ message: 'not equal' });
  const { errors, first } = ended([failure, new TypeError('later')], () => ({ message: 'assert.strictEqual(received, expected)' }));

  expect(errors[0]).toEqual({ message: 'assert.strictEqual(received, expected)', name: 'AssertionError' });
  expect(first).toBe(failure);
});

it('leaves a thrown value that is no object as it is, and a case that passed with nothing thrown', () => {
  expect(ended(['plain text'])).toEqual({ errors: ['plain text'], first: 'plain text' });
  expect(ended([])).toEqual({ errors: [], first: undefined });
});

it('passes over an event that comes with no case, such as the run starting, and reads nothing of it', () => {
  let handle: Handler | undefined;
  const thrownBy = keepThrown((handler) => (handle = handler));
  const test = { errors: [new TypeError('before any case')] as unknown[] };
  handle!({ name: 'run_start' }, {});
  handle!({ name: 'test_done', test }, {});

  expect(test.errors[0]).toBeInstanceOf(TypeError);
  expect(thrownBy(test)).toEqual(expect.objectContaining({ message: 'before any case' }));
});
