import { ready } from '../src/ready';

jest.retryTimes(1);

describe('the retried group', () => {
  jest.retryTimes(1, { entireDescribe: true });

  it('fails in both runs of the group', () => {
    expect(ready()).toBe(true);
  });
});

describe('the failed setup', () => {
  beforeAll(() => {
    if (!ready()) throw new Error('setup failed');
  });

  it('has a failure already when it starts', () => {
    expect(ready()).toBe(true);
  });
});

it('waits past the run deadline', async () => {
  if (!ready()) await new Promise<void>(() => {});
}, 60_000);
