// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { block, growFixture, INDEX, PAY as PAY_TEXT, PAY_TEST, type GrowIndex } from './grow.fixture.js';

/**
 * `variance grow --closes`: whether a test written against a region `grow`
 * named closes it, read from the record alone. `refunds` is the red test
 * of `refund`, which every question about `pay.ts` alone touches; `rates` pins
 * `rate`, the neighbour package b's `uses fee` shares with `fee`.
 */

const { checkout, grow } = growFixture();

const TESTS = `${PAY_TEST}
it('refunds', () => {
  expect(refund(2)).toBe(-2);
});

it('rates', () => {
  expect(rate()).toBe(2);
});
`;
const PAY = 'packages/a/src/pay.ts';
const RATE = 'packages/a/src/rate.ts';
const OWN = 'packages/a/src/pay.test.ts';

/** {@link INDEX} with `refunds` (case 2) and `rates` (case 3) recorded, each entering what `entered` says. */
function recorded(entered: { readonly refunds?: string; readonly rates?: string }, ends: { readonly refunds?: boolean | null; readonly rates?: boolean } = {}): GrowIndex {
  const enters = (name: string, own: readonly number[]): readonly number[] =>
    [...own, ...(entered.refunds === name ? [2] : []), ...(entered.rates === name ? [3] : [])];
  return {
    tests: [
      ...INDEX.tests,
      ends.refunds === null ? { id: 'r', file: OWN, name: 'refunds' } : { id: 'r', file: OWN, name: 'refunds', stopped: ends.refunds ?? true },
      { id: 'q', file: OWN, name: 'rates', stopped: ends.rates ?? false },
    ],
    modules: [
      {
        file: PAY,
        blocks: [
          block('pay', 1, 3, enters('pay', [0])), block('pay', 2, 2, [], 'branch', 'if#0/else'),
          block('fee', 5, 10, [1]), block('fee', 6, 8, [1], 'branch', 'if#0/then'), block('fee', 9, 9, [1], 'continuation', 'if#0/after'),
          block('refund', 12, 14, enters('refund', [])),
        ],
      },
      { file: RATE, blocks: [block('rate', 1, 3, enters('rate', [1]))] },
      INDEX.modules[2]!,
      INDEX.modules[3]!,
    ],
  };
}

/** The id `grow` gives a region before any test closes it. */
async function idOf(name: string, ...area: string[]): Promise<string> {
  const { out } = await grow(await checkout(), ...area, '--format', 'json');
  const row = (JSON.parse(out) as { unguarded: { id: string; name: string; region: string }[] }).unguarded.find((one) => one.name === name && one.region === 'function');
  return row!.id;
}

interface Verdict {
  verdict: 'accepted' | 'rejected';
  reason?: string;
  id: string;
  test: { file: string; name: string };
  region: { name: string; move: string };
  attempts?: string[];
  before: Record<string, number>;
  after: Record<string, number>;
}

async function closes(index: GrowIndex, argv: readonly string[], attempts?: Parameters<typeof checkout>[0]['attempts']): Promise<{ code: number; verdict: Verdict; err: string }> {
  return closesIn(await checkout({ suites: { unit: index }, payTest: TESTS, ...(attempts === undefined ? {} : { attempts }) }), argv);
}

async function closesIn(root: string, argv: readonly string[]): Promise<{ code: number; verdict: Verdict; err: string }> {
  const { code, out, err } = await grow(root, ...argv, '--format', 'json');
  return { code, err, verdict: JSON.parse(out === '' ? 'null' : out) as Verdict };
}

describe('variance grow --closes', () => {
  it('rejects a test the record does not show entering the region as missing it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({ refunds: 'pay' }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'missed', id, test: { file: OWN, name: 'refunds' }, region: { name: 'refund', move: 'red' } });
    expect(code).toBe(1);
  });

  it('accepts a red test that entered the region, failed and cites its assertion, and counts one unguarded region fewer', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }]);

    expect(err).toBe('');
    expect(verdict).toMatchObject({ verdict: 'accepted', id, region: { name: 'refund', move: 'red' } });
    expect(verdict.reason).toBeUndefined();
    expect(verdict.after.unwalked).toBe(verdict.before.unwalked! - 1);
    expect(verdict.after['to-read']).toBe(verdict.before['to-read']! + 1);
    expect(code).toBe(0);
  });

  it('rejects a pin with one failing attempt among passing ones as unstable, over the one run it read', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { code, verdict } = await closes(
      recorded({ rates: 'rate' }),
      ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`],
      [{ case: 'q', attempt: 1, ended: 'failed' }, { case: 'q', attempt: 2, ended: 'passed' }],
    );

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unstable', region: { name: 'rate', move: 'pin' }, attempts: ['failed', 'passed'] });
    expect(code).toBe(1);
  });

  it('accepts a pin every attempt of which passed, over a record that kept attempts', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { code, verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`], [{ case: 'q', attempt: 1, ended: 'passed' }, { case: 'q', attempt: 2, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'rate', move: 'pin' }, attempts: ['passed', 'passed'] });
    expect(verdict.after['foreign-only']).toBe(verdict.before['foreign-only']! - 1);
    expect(code).toBe(0);
  });

  it('accepts a red test recorded only in a suite cut later, where a branch written above the region moved its address', async () => {
    // `integration` ran after a branch was written above `fee`'s: the old branch is `if#1` there, and the new one took `if#0`.
    const fee = ['export function fee(amount: number): number {', '  if (amount < 0) {', '    return 2;', '  }', '  if (amount > 10) {', '    return 1;', '  }', '  return 0;', '}'];
    const lines = PAY_TEXT.split('\n');
    const pay = INDEX.modules[0]!;
    const unit: GrowIndex = { tests: INDEX.tests, modules: [{ ...pay, blocks: pay.blocks.map((one) => (one.path === 'if#0/then' ? { ...one, crossings: [] } : one)) }, ...INDEX.modules.slice(1)] };
    const later: GrowIndex = {
      tests: [{ id: 'r', file: OWN, name: 'refunds', stopped: true }],
      modules: [{ file: PAY, blocks: [block('fee', 5, 13, [0]), block('fee', 6, 8, [], 'branch', 'if#0/then'), block('fee', 9, 11, [0], 'branch', 'if#1/then')] }],
    };
    const root = await checkout({
      suites: { unit, integration: null }, payTest: TESTS, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }], later: { pay: [...lines.slice(0, 4), ...fee, ...lines.slice(10)].join('\n'), suites: { integration: later } },
    });
    const area = ['--file', PAY, '--function', 'fee'];
    // The id `grow` gives the branch on `unit` alone: the later cut's own `if#0` is a second branch on the same lines.
    const listed = JSON.parse((await grow(await checkout({ suites: { unit }, payTest: TESTS }), ...area, '--format', 'json')).out) as { unguarded: { id: string; region: string; startLine: number }[] };
    const id = listed.unguarded.find((row) => row.region === 'branch' && row.startLine === 6)!.id;
    const { code, out } = await grow(root, ...area, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`, '--format', 'json');

    expect(JSON.parse(out)).toMatchObject({ verdict: 'accepted', id, region: { region: 'branch', move: 'red' } });
    expect(code).toBe(0);
  });

  it('rejects a test that cites no line', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'uncited' });
  });

  it('rejects a test that cites a line outside its own body', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:6`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'outside' });
  });

  it('rejects a red test that passes on the code as it is', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: false }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'passed' }, { case: 'r', attempt: 2, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'passing', region: { move: 'red' } });
  });

  it('says in text the one reason, that lines are as recorded, and that nothing ran', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'pay' }) }, payTest: TESTS });
    const { code, out } = await grow(root, '--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`);

    expect(out).toContain(`rejected: ${OWN} refunds does not close ${id}`);
    expect(out).toContain('the record does not show it entering');
    expect(out).toContain('Lines are as recorded. Nothing ran');
    expect(code).toBe(1);
  });

  it('says in text an accepted pin, and that every attempt of the one run it read passed', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const root = await checkout({ suites: { unit: recorded({ rates: 'rate' }) }, payTest: TESTS, attempts: [{ case: 'q', attempt: 1, ended: 'passed' }, { case: 'q', attempt: 2, ended: 'passed' }] });
    const { code, out } = await grow(root, '--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`);

    expect(out).toContain(`accepted: ${OWN} rates closes ${id}`);
    expect(out).toContain('it entered the region and every attempt passed: read 1 run that showed it entering, 2 attempts.');
    expect(code).toBe(0);
  });
});

describe('variance grow --closes, the rules', () => {
  it('judges one of two new tests entering the same region, which the other alone would guard', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    const twice: GrowIndex = {
      tests: [...index.tests, { id: 'g', file: OWN, name: 'refunds again', stopped: true }],
      modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name === 'refund' ? block('refund', 12, 14, [2, 4]) : one)) }, ...index.modules.slice(1)],
    };
    const root = await checkout({ suites: { unit: twice }, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }], payTest: `${TESTS}\nit('refunds again', () => {\n  expect(refund(3)).toBe(-3);\n});\n` });
    const { code, out, err } = await grow(root, '--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`, '--format', 'json');

    expect(err).toBe('');
    expect(JSON.parse(out)).toMatchObject({ verdict: 'accepted', id, region: { name: 'refund', move: 'red' } });
    expect(code).toBe(0);
  });

  it('rejects a pin every attempt of which failed as unstable, the one rule a pin has', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(
      recorded({ rates: 'rate' }),
      ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`],
      [{ case: 'q', attempt: 1, ended: 'failed' }, { case: 'q', attempt: 2, ended: 'failed' }],
    );

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unstable', attempts: ['failed', 'failed'] });
  });

  it('holds a test of a region the change neither touches nor neighbours to a pin\'s rule: every attempt passed', async () => {
    const id = await idOf('refund', '--file', `${PAY},${RATE}`, '--function', 'fee');
    const argv = ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
    const { code, verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: false }), argv, [{ case: 'r', attempt: 1, ended: 'passed' }, { case: 'r', attempt: 2, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'refund', move: 'none' }, attempts: ['passed', 'passed'] });
    expect(code).toBe(0);
  });

  it('says a red test whose only attempt was skipped ended in a way the record does not say', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: null }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'skipped' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown' });
  });

  it('says a red test the record kept no end of is unknown, not accepted', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: null }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', region: { move: 'red' } });
  });

  it('says a pin over a record that kept no attempts is unknown, since it cannot say the case was never retried', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', region: { move: 'pin' } });
  });

  it('rejects a test the record does not hold as unrecorded', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({}), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds later`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unrecorded' });
    expect(code).toBe(1);
  });

  it('rejects another package\'s test as foreign, which leaves the region unguarded on the next grow', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({});
    const foreign: GrowIndex = { ...index, modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name === 'refund' ? block('refund', 12, 14, [1]) : one)) }, ...index.modules.slice(1)] };
    const { code, verdict } = await closes(foreign, ['--file', PAY, '--closes', id, '--test', 'packages/b/src/use.test.ts:uses fee', '--cites', 'packages/b/src/use.test.ts:5']);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'foreign', region: { name: 'refund' } });
    expect(code).toBe(1);
    const next = JSON.parse((await grow(await checkout({ suites: { unit: foreign }, payTest: TESTS }), '--file', PAY, '--format', 'json')).out) as { unguarded: { id: string; kind: string }[] };
    expect(next.unguarded.find((row) => row.id === id)).toMatchObject({ kind: 'foreign-only' });
  });
});

describe('variance grow --closes, the run that proved entry', () => {
  it('reads the end of a red test from the suite whose run entered the region, not from another suite\'s run of the same case', async () => {
    const id = await idOf('refund', '--file', PAY);
    // `unit` ran `refunds` into `pay` alone, and it failed there; `integration` ran it into `refund`, where it passed.
    const unit = recorded({ refunds: 'pay' });
    const entering = recorded({ refunds: 'refund' });
    const integration: GrowIndex = { ...entering, tests: entering.tests.map((test) => (test.id === 'r' ? { ...test, id: 'r2' } : test)) };
    const root = await checkout({
      suites: { unit, integration }, payTest: TESTS,
      attempts: [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }, { case: 'r2', attempt: 1, ended: 'passed' }, { case: 'r2', attempt: 2, ended: 'passed' }],
    });
    const { verdict } = await closesIn(root, ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'passing', attempts: ['passed', 'passed'] });
  });

  it('says a red test expected to fail is passing when its runner passed it, though its body stopped', async () => {
    const id = await idOf('refund', '--file', PAY);
    // Playwright's `test.fail()` passes when its body throws: the record marks the body stopped and keeps the runner's end.
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: true }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'passing', region: { move: 'red' }, attempts: ['passed'], runs: 1 });
  });

  it('accepts a pin run once that passed: the record keeps the one end of a case its runner did not retry', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`], [{ case: 'q', attempt: 1, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { move: 'pin' }, attempts: ['passed'], runs: 1 });
  });

  it('says a pin is unknown when the run that entered it kept no end of it', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`], []);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', region: { move: 'pin' } });
  });
});

describe('variance grow --closes, refused', () => {
  it('refuses an id no region of the area has, as the operator\'s', async () => {
    const root = await checkout({ suites: { unit: recorded({ refunds: 'refund' }) }, payTest: TESTS });
    const { code, err } = await grow(root, '--file', PAY, '--closes', '0123456789', '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`);

    expect(err).toContain('No region of this area has the id `0123456789`');
    expect(code).toBe(2);
  });

  it.each([
    [['--test', `${OWN}:refunds`], '`--test` and `--cites` name the test that closes a region'],
    [['--closes', 'refund', '--test', `${OWN}:refunds`], '`--closes` takes the id `grow` gave an unguarded region'],
    [['--closes', '0123456789', '--test', OWN], '`--closes` needs `--test <file>:<name>`'],
    [['--closes', '0123456789'], '`--closes` needs `--test <file>:<name>`'],
    [['--closes', '0123456789', '--test', `${OWN}:refunds`, '--cites', OWN], '`--cites` takes `<file>:<line>`'],
  ])('refuses %j', async (argv, said) => {
    const { code, err } = await grow(await checkout(), '--file', PAY, ...argv);

    expect(err).toContain(said);
    expect(code).toBe(2);
  });
});
