import { test as recorded } from './recorded.js';
import { start } from './start.js';

/** A worker fixture two specs share, whose teardown starts a program after both have answered. */
export const test = recorded.extend<object, { server: string }>({
  // eslint-disable-next-line no-empty-pattern
  server: [async ({}, use) => {
    await use('up');
    start('late');
  }, { scope: 'worker' }],
});
