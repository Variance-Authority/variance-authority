import { drift, price, stray, tell, told, total, unread } from '../src/repeated';

let read: number | undefined;

afterEach(() => {
  if (read !== undefined) expect(read).toBe(3);
  read = undefined;
});

// Each fails after its body ended, or through a callback: what only Jest has of a repeated case.
it('checks by a snapshot', () => {
  expect(price(1)).toMatchInlineSnapshot(`2`);
});

it('checks in a hook after it', () => {
  read = total(1);
});

it('waits for its callback', (done) => {
  tell(done);
}, 60_000);

it('checks in a timer it waits past', async () => {
  const got = stray(1);
  setTimeout(() => {
    if (got !== 4) throw new Error('strayed');
  }, 1);
  await new Promise((wake) => setTimeout(wake, 20));
});

it('checks in a promise nothing waits for', async () => {
  const got = drift(1);
  unread(1);
  void Promise.resolve().then(() => {
    if (got !== 5) throw new Error('drifted');
  });
  await new Promise((wake) => setTimeout(wake, 20));
});

it('checks a module loaded again, on a faked clock', async () => {
  jest.useFakeTimers();
  jest.resetModules();
  try {
    const { later } = require('../src/repeated') as typeof import('../src/repeated');
    const got = later(1);
    jest.runAllTimers();
    expect(await got).toBe(7);
  } finally {
    jest.useRealTimers();
  }
});

it('checks before it calls back', (done) => {
  const got = told(1);
  setTimeout(() => {
    expect(got).toBe(8);
    done();
  }, 1);
});
