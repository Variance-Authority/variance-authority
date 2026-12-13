import { ready } from '../src/ready';

jest.retryTimes(1, { retryImmediately: true });

let attempts = 0;
it.concurrent('fails on both attempts', () => {
  expect(ready()).toBe(true);
});

it.concurrent('fails once and waits on its retry', async () => {
  const available = ready();
  if (!available && attempts++ > 0) await new Promise<void>(() => {});
  expect(available).toBe(true);
}, 60_000);
