import { total } from '../src/cart';

// Every way a first attempt ends without its body throwing, each followed by a
// second attempt. The runner knows how each ended; the body does not.
jest.retryTimes(1, { logErrorsBeforeRetry: true });
const entered: Record<string, number> = {};
const attempt = (name: string): number => (entered[name] = (entered[name] ?? 0) + 1);

it('answers late and then passes', async () => {
  if (attempt('late') === 1) await new Promise((settle) => setTimeout(settle, 300));
  expect(total([1])).toBe(1);
}, 100);

it('never answers and then passes', async () => {
  if (attempt('never') === 1) await new Promise(() => {});
  expect(total([1])).toBe(1);
}, 100);

it('fails through done and then passes', (done) => {
  const mine = attempt('done');
  setTimeout(() => {
    try {
      expect(total([mine])).toBe(2);
      done();
    } catch (failed) {
      done(failed);
    }
  }, 5);
});

describe('hooked', () => {
  afterEach(() => {
    if (attempt('hook') === 1) throw new Error('afterEach failed once');
  });
  it('fails in afterEach and then passes', () => {
    expect(total([1])).toBe(1);
  });
});

it('fails twice', () => {
  expect(total([attempt('twice')])).toBe(99);
});

// One name, two declarations: the report cannot say which of them was retried.
it('twin', () => {
  expect(total([attempt('twin')])).toBe(2);
});
it('twin', () => {
  expect(total([1])).toBe(1);
});

it('runs once', () => {
  expect(total([1])).toBe(1);
});

// It asserts nothing and ends at once: the late answer of the first case lands
// in the one that waits for it, so this one's count is zero.
it('passes without asserting', () => {
  total([1]);
});

it('waits for the late answer', async () => {
  await new Promise((settle) => setTimeout(settle, 400));
});

// One case for each way a case run once ends: `runs once` passed.
it('fails', () => {
  expect(total([1])).toBe(2);
});

// Jest cannot skip a case once it runs, and one `it.skip` declares never runs:
// it reaches nothing, so the record holds no row of it and no end.
it.skip('is skipped', () => {
  expect(total([1])).toBe(1);
});

// Two cases at once on the one expect Jest keeps: the first to end reads what
// both asserted and clears it, so the other would read none. Jest runs cases at
// once only beside others of their own describe, and the describe makes each
// case's full name more than its own.
describe('at once', () => {
  it.concurrent('asserts on the shared expect beside another', async () => {
    expect(total([1])).toBe(1);
    await new Promise((settle) => setTimeout(settle, 20));
  });

  it.concurrent('asserts and ends first', async () => {
    expect(total([2])).toBe(2);
    await new Promise((settle) => setTimeout(settle, 10));
  });
});
