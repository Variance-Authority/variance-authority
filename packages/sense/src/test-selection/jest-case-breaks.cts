// compass: variance-authority.reach
/**
 * Jest's seam for a case repeated once per break, on the switchboard
 * `case-breaks.cts` keeps. jest-circus repeats a case only through its retry,
 * with the hooks around each attempt, and only while the case holds an error:
 * so the seam takes each attempt's errors as it ends, and leaves one of its own
 * while another attempt is owed. `jest-setup.cts` loads it, in the test file's
 * context, when the run names a plan.
 */

import seam = require('./case-breaks.cjs');

type Board = NonNullable<ReturnType<typeof seam.switchboard>>;
type Attempt = NonNullable<Board['attempt']>;
type PlannedCase = Parameters<typeof seam.attemptAfter>[0];
type Body = (this: unknown, ...args: unknown[]) => unknown;

/** A describe block or a case as jest-circus holds it: only what is read or set. */
interface Block {
  readonly type: string;
  readonly name: string;
  readonly parent?: Block | undefined;
  readonly children?: readonly Block[];
  readonly concurrent?: boolean;
  readonly failing?: boolean;
  mode?: string | null | undefined;
  fn?: unknown;
  errors: unknown[];
  /** The rejections nothing handled while the case ran, where this jest-circus keeps them by case. */
  readonly unhandledRejectionErrorByPromise?: { clear(): void };
}

/** An event jest-circus hands a handler. */
interface CircusEvent {
  readonly name: string;
  readonly test?: unknown;
}

interface CircusState {
  readonly rootDescribeBlock?: unknown;
  /** The blocks a project retries whole, where this jest-circus has them. */
  readonly describeRetryOptions?: { has(block: unknown): boolean };
}

/** Where `jest.retryTimes` leaves what jest-circus reads as it starts a block. */
const RETRY = { times: Symbol.for('RETRY_TIMES'), immediately: Symbol.for('RETRY_IMMEDIATELY'), wait: Symbol.for('WAIT_BEFORE_RETRY') };

/** The individual retry budget Jest reads from this test realm. */
function retryLimit(): number {
  const realm = globalThis as Record<symbol, unknown>;
  return Number.parseInt(String(realm[RETRY.times]), 10) || 0;
}

/** One planned case here, its attempts counted, the one it runs next, and its body while the seam's stands in for it. */
interface Planned extends PlannedCase {
  repeat: number;
  next: Attempt;
  body?: unknown;
  /** Calls off the deadline of the open attempt. */
  callOff?: () => void;
  /** Whether the open attempt had failed before its deadline stopped it, so that it waited for nothing but a callback its failure took away. */
  failedFirst?: boolean;
}

/**
 * Repeat the planned cases of the asked file. `register` adds a jest-circus
 * handler, after the runner's own, so a failure Jest adds as a case ends, such
 * as a snapshot's, is read; `nameOf` names a case as the record does, and
 * `thrownBy` gives what one that ended threw first.
 */
function repeatCases(register: (handler: (event: CircusEvent, state: CircusState) => void) => void, nameOf: (test: Block) => string, testFile: () => string | undefined, thrownBy: (test: Block) => unknown): void {
  const board = seam.switchboard();
  if (board === undefined) return;
  const { plan, write } = board;
  const owner = seam.ownersOf(board);
  const planned = new WeakMap<object, Planned>();
  /** Each attempt's case. */
  const caseOf = new WeakMap<Attempt, string>();
  /** The cases whose first clean attempt has its line, which every other line of a case follows. */
  const hasClean = new Set<string>();

  /**
   * Plan each case the plan names, skip every other, and say how many there
   * are. Declined, so that a run of its own tries its breaks: a concurrent case,
   * since one switch cannot tell two apart, one expected to fail, and one the
   * project retries, alone or with its block.
   */
  const collected = (root: Block, state: CircusState): void => {
    const realm = globalThis as Record<symbol, unknown>;
    const retried = retryLimit() > 0;
    let [count, most] = [0, 0];
    const visit = (block: Block, beside: boolean): void => {
      const held = beside || state.describeRetryOptions?.has(block) === true;
      if (block.type !== 'test') return block.children?.forEach((each) => visit(each, held));
      const name = nameOf(block);
      const breaks = plan.cases[name] ?? [];
      if (breaks.length === 0 || held || retried || block.concurrent === true || block.failing === true || block.mode === 'todo' || block.mode === 'skip') {
        if (block.mode !== 'todo') block.mode = 'skip';
        return;
      }
      planned.set(block, { name, breaks, tried: 0, open: 0, repeat: 0, next: { kind: 'clean', hit: new Set(), errors: 0 } });
      count += 1;
      most = Math.max(most, seam.repeatsOf(breaks.length));
    };
    visit(root, false);
    realm[RETRY.times] = most;
    realm[RETRY.immediately] = true;
    realm[RETRY.wait] = 0;
    write({ planned: count });
  };

  const begin = (test: object): void => {
    const own = planned.get(test);
    board.attempt = own?.next ?? { kind: 'other' };
    if (own === undefined) return;
    caseOf.set(own.next, own.name);
    delete own.failedFirst;
    if (own.next.kind === 'break') write({ name: own.name, repeat: own.repeat, break: own.next.id, begun: true });
  };

  const end = (test: Block): void => {
    const own = planned.get(test);
    const ended = board.attempt;
    board.attempt = undefined;
    if (own === undefined || ended === undefined) return;
    if (own.body !== undefined) test.fn = own.body;
    delete own.body;
    // Jest's own limit may have ended the attempt first, and a deadline left running would fail the attempt after it.
    own.callOff?.();
    const how = ended.kind === 'break' && own.failedFirst === true ? { kind: ended.kind, id: ended.id, reached: ended.reached, errors: ended.errors } : ended;
    const line = seam.lineOfEnd(own, how, own.repeat, { failed: test.errors.length > 0, skipped: false, thrown: thrownBy(test) });
    if (line !== undefined) write(line);
    hasClean.add(own.name);
    own.repeat += 1;
    own.next = seam.attemptAfter(own, 0);
    // jest-circus before 30.5 keeps these through a retry and fails each later attempt by them.
    test.unhandledRejectionErrorByPromise?.clear();
    // Read above: what is left here only says whether jest-circus runs the case again, which takes it away first.
    test.errors = own.next.kind === 'vacant' ? [] : [new Error('variance proves: the case is repeated under its next break')];
  };

  /** An error nothing caught, as jest-circus hears it in the context that started the work: one an attempt left behind once it ended leaves unsaid the groups around it, of its case and of the case it may be charged to. */
  const uncaught = (): void => {
    const from = owner.getStore();
    if (from === undefined || from === board.attempt) return;
    const names = [from, board.attempt].flatMap((each) => (each === undefined ? [] : caseOf.get(each) ?? []));
    for (const name of new Set(names)) if (hasClean.has(name)) write({ name, late: true });
  };

  register((event, state) => {
    switch (event.name) {
      case 'run_start':
        if (seam.asks(plan, testFile()) && state.rootDescribeBlock !== undefined) collected(state.rootDescribeBlock as Block, state);
        return;
      case 'test_start':
        return begin(event.test as Block);
      case 'test_fn_start': {
        const test = event.test as Block;
        const own = planned.get(test);
        if (own === undefined || board.attempt === undefined || typeof test.fn !== 'function') return;
        own.body = test.fn;
        test.fn = within(board.attempt, own, test, test.fn as Body);
        return;
      }
      case 'error':
        return uncaught();
      case 'test_skip':
      case 'test_todo':
        board.attempt = undefined;
        return;
      case 'test_done':
        return end(event.test as Block);
    }
  });

  /**
   * The case's body under `attempt`: timed on the clean one, and stopped on a
   * break's once it has run past the deadline that time gives, as hung.
   * jest-circus's own limit ends with the attempt, so nothing waits it out.
   * Code that never yields is left to the run's deadline.
   */
  const within = (attempt: Attempt, own: Planned, test: Block, body: Body): Body => {
    const run = function (this: unknown, ...args: unknown[]): unknown {
      const started = seam.now();
      const settled = (): void => {
        if (attempt.kind === 'clean') own.took ??= seam.now() - started;
        // Not a later attempt's: a body may settle once Jest's limit has ended its own.
        if (board.attempt === attempt) own.callOff?.();
      };
      const stopAfter = (fail: (error: Error) => void): void => {
        if (attempt.kind !== 'break' || own.took === undefined) return;
        own.callOff = seam.stopHung(plan.deadline, own.took, attempt, (error) => {
          own.failedFirst = test.errors.length > 0;
          fail(error);
        });
      };
      const [done] = args;
      if (body.length > 0 && typeof done === 'function') {
        stopAfter((error) => void done(error));
        const called = (...said: unknown[]): unknown => {
          if (attempt.kind === 'break' && attempt.hung === true) return undefined;
          settled();
          return done(...said);
        };
        try {
          return owner.run(attempt, () => body.call(this, called));
        } catch (error) {
          settled();
          throw error;
        }
      }
      const ran = owner.run(attempt, () => body.apply(this, args));
      if (!seam.thenable(ran)) {
        settled();
        return ran;
      }
      return new Promise((resolve, reject) => {
        stopAfter(reject);
        ran.then((value) => (settled(), resolve(value)), (error: unknown) => (settled(), reject(error)));
      });
    };
    // Jest reads the arity: a body declared with `done` and handed over with none is never called back.
    Object.defineProperty(run, 'length', { value: body.length, configurable: true });
    return run;
  };
}

export = { repeatCases, retryLimit };
