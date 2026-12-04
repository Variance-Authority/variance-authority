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
function recorded(entered: { readonly refunds?: string; readonly rates?: string }, ends: { readonly refunds?: boolean; readonly rates?: boolean } = {}): GrowIndex {
  const enters = (name: string, own: readonly number[]): readonly number[] =>
    [...own, ...(entered.refunds === name ? [2] : []), ...(entered.rates === name ? [3] : [])];
  return {
    tests: [
      ...INDEX.tests,
      { id: 'r', file: OWN, name: 'refunds', stopped: ends.refunds ?? true },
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
  const root = await checkout({ suites: { unit: index }, payTest: TESTS, ...(attempts === undefined ? {} : { attempts }) });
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
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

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
    const { code, verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`], []);

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'rate', move: 'pin' }, attempts: ['passed'] });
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
      suites: { unit, integration: null }, payTest: TESTS, later: { pay: [...lines.slice(0, 4), ...fee, ...lines.slice(10)].join('\n'), suites: { integration: later } },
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
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: false }), ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'passing', region: { move: 'red' } });
  });

  it('says in text the one reason, and that it read one recorded run and ran nothing', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'pay' }) }, payTest: TESTS });
    const { code, out } = await grow(root, '--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`);

    expect(out).toContain(`rejected: ${OWN} refunds does not close ${id}`);
    expect(out).toContain('the record does not show it entering');
    expect(out).toContain('Nothing ran');
    expect(code).toBe(1);
  });

  it('says in text an accepted pin, and that every attempt of the one run it read passed', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const root = await checkout({ suites: { unit: recorded({ rates: 'rate' }) }, payTest: TESTS, attempts: [] });
    const { code, out } = await grow(root, '--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`);

    expect(out).toContain(`accepted: ${OWN} rates closes ${id}`);
    expect(out).toContain('it entered the region and every attempt passed: read one run, 1 attempt.');
    expect(code).toBe(0);
  });
});
