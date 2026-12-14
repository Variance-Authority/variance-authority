// compass: variance-authority.reach
import ends = require('./standalone-ends.cjs');

interface Block {
  readonly name: string;
  readonly parent?: Block | undefined;
}

interface Test extends Block {
  errors: unknown[];
  readonly invocations: number;
}

interface State {
  readonly describeRetryOptions?: { get(block: Block): { readonly numRetries: unknown } | undefined };
}

interface Event {
  readonly name: string;
  readonly test?: unknown;
  readonly describeBlock?: Block;
  readonly hook?: { readonly type: string; readonly parent: Block } | undefined;
}

type Row = Parameters<ReturnType<typeof ends.failureWriter>>[0];

const count = (value: unknown): number => Number.parseInt(String(value), 10) || 0;

function within(block: Block | undefined, ancestor: Block): boolean {
  for (let cursor = block; cursor != null; cursor = cursor.parent) if (cursor === ancestor) return true;
  return false;
}

/** The outermost describe whose retry may replace an outcome inside it. */
function describeRetry(block: Block | undefined, state: State, used: ReadonlyMap<Block, number>): { group?: Block; configured: boolean } {
  let group: Block | undefined;
  let configured = false;
  for (let cursor = block; cursor != null; cursor = cursor.parent) {
    const options = state.describeRetryOptions?.get(cursor);
    if (options === undefined) continue;
    configured = true;
    if (count(options.numRetries) > (used.get(cursor) ?? 0)) group = cursor;
  }
  return group === undefined ? { configured } : { group, configured };
}

/** Keep terminal failures while the file is still running. */
function keepStandaloneFailures(
  register: (handler: (event: Event, state: State) => void) => void,
  fileOf: () => string | undefined,
  nameOf: (test: Test) => string,
  thrownBy: (test: Test) => unknown,
): void {
  const directory = process.env[ends.ENDS_VARIABLE];
  if (directory === undefined) return;
  const { errorFields } = require('./case-breaks.cjs') as typeof import('./case-breaks.cjs');
  const { retryLimit } = require('./jest-case-breaks.cjs') as typeof import('./jest-case-breaks.cjs');
  const write = ends.failureWriter(directory);
  const retryLimits = new WeakMap<Block, number>();
  const used = new Map<Block, number>();
  const inheritedErrors = new WeakSet<Test>();
  let group: Block | undefined;
  const pending = new Map<Test, Row>();

  const rememberLimit = (block: Block | undefined): void => {
    if (block == null || retryLimits.has(block)) return;
    retryLimits.set(block, retryLimit());
  };

  register(({ name, test, describeBlock, hook }, state) => {
    const held = test as Test | undefined;
    const allHooks = hook?.type === 'beforeAll' || hook?.type === 'afterAll';
    const block = describeBlock ?? held?.parent ?? (allHooks ? hook.parent : undefined);
    // The next sibling or enclosing block runs only after Jest resolves the
    // group's retries. Its own run_describe_finish also fires before a retry.
    if (group !== undefined && (name === 'run_finish' || (block != null && !within(block, group)))) {
      for (const row of pending.values()) write(row);
      pending.clear();
      group = undefined;
    }
    if (name === 'describe_retry' && describeBlock !== undefined) {
      used.set(describeBlock, (used.get(describeBlock) ?? 0) + 1);
      for (const nested of used.keys()) if (nested !== describeBlock && within(nested, describeBlock)) used.delete(nested);
      for (const test of pending.keys()) if (within(test.parent, describeBlock)) pending.delete(test);
      return;
    }
    if (name === 'run_describe_start' && describeBlock !== undefined) {
      rememberLimit(describeBlock.parent);
      retryLimits.delete(describeBlock);
      return;
    }
    if (name === 'concurrent_tests_start' || name === 'test_start') {
      // Jest takes the block's retry setting after beforeAll and before its
      // children. A test that inherits an error skips individual retries.
      rememberLimit(block);
      if (held !== undefined && held.errors.length > 0) inheritedErrors.add(held);
      return;
    }
    if (name !== 'test_done' || held === undefined) return;
    if (held.errors.length === 0) {
      pending.delete(held);
      return;
    }
    const retry = describeRetry(block, state, used);
    const limit = block == null ? 0 : retryLimits.get(block) ?? 0;
    if (!retry.configured && !inheritedErrors.has(held) && held.invocations <= limit) return;
    const file = fileOf();
    if (file === undefined) return;
    const thrown = thrownBy(held);
    const failure = typeof thrown === 'string' ? thrown : errorFields(thrown);
    const row = { file, name: nameOf(held), invocation: held.invocations, failure };
    if (retry.group === undefined) write(row);
    else {
      group = retry.group;
      pending.set(held, row);
    }
  });
}

export = { keepStandaloneFailures };
