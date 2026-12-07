import { total } from '../src/cart';

// Every way a first attempt ends without its body throwing, each followed by a
// second attempt. The runner knows how each ended; the body does not.
const entered: Record<string, number> = {};
const attempt = (name: string): number => (entered[name] = (entered[name] ?? 0) + 1);

it('answers late and then passes', { retry: 1, timeout: 100 }, async () => {
  if (attempt('late') === 1) await new Promise((settle) => setTimeout(settle, 300));
  expect(total([1])).toBe(1);
});

it('never answers and then passes', { retry: 1, timeout: 100 }, async () => {
  if (attempt('never') === 1) await new Promise(() => {});
  expect(total([1])).toBe(1);
});

it('fails twice', { retry: 1 }, () => {
  expect(total([attempt('twice')])).toBe(99);
});

// One name, two declarations: the report cannot say which of them was retried.
it('twin', { retry: 1 }, () => {
  expect(total([attempt('twin')])).toBe(2);
});
it('twin', () => {
  expect(total([1])).toBe(1);
});

// Two repeats, each failing once: Rstest counts two retries and numbers both
// failures 0, so its report cannot say which run was which attempt.
it('fails once in each repeat', { repeats: 1, retry: 1 }, () => {
  expect(total([attempt('repeat') % 2])).toBe(0);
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

// Skipped once it ran, so it reached the code and the record has a row for it.
it('is skipped', (context) => {
  total([1]);
  context.skip();
});

// Its first try asserts on the context's own expect and fails; its second
// asserts nothing and passes.
it('asserts on its own expect and then passes without', { retry: 1 }, ({ expect }) => {
  if (attempt('own') === 1) expect(total([1])).toBe(2);
});

// It asserts once on the context's own expect and once on the shared one, through a helper.
const sharedCheck = (): void => {
  expect(total([1])).toBe(1);
};
it('asserts on both expects and passes', ({ expect }) => {
  expect(total([2])).toBe(2);
  sharedCheck();
});

// Two cases at once: the shared expect counts both, and the context's own misses what a helper asserts on the shared one.
it.concurrent('asserts on the shared expect beside another', async () => {
  expect(total([1])).toBe(1);
  await new Promise((settle) => setTimeout(settle, 20));
});

it.concurrent('asserts on its own expect beside another', async ({ expect }) => {
  await new Promise((settle) => setTimeout(settle, 10));
  expect(total([1])).toBe(1);
  expect(total([2])).toBe(2);
});

// It fails one assertion, and its failure callback asserts once more: both are the try's.
it('asserts again once it failed', (context) => {
  context.onTestFailed(() => {
    expect(total([1])).toBe(1);
  });
  expect(total([1])).toBe(2);
});

// It passes, and a finish callback it registers asserts once more: both are the try's.
it('asserts again once it passed', (context) => {
  context.onTestFinished(() => {
    expect(total([1])).toBe(1);
  });
  expect(total([1])).toBe(1);
});

// It fails on the shared expect, and its failure callback asserts on the context's own.
it('fails and then asserts on its own expect', (context) => {
  context.onTestFailed(() => {
    context.expect(total([1])).toBe(1);
  });
  expect(total([1])).toBe(2);
});
