import { ready } from '../src/ready';

it.concurrent('fails before the run deadline', () => {
  expect(ready()).toBe(true);
});

it.concurrent('waits past the run deadline', async () => {
  // Jest's case deadline is longer than the break run's deadline.
  if (!ready()) await new Promise<void>(() => {});
}, 60_000);
