// compass: variance-authority.reach
import { block, growFixture, INDEX, PAY_TEST, type GrowCheckout, type GrowIndex } from './grow.fixture.js';

/**
 * The checkouts `variance grow --closes` is asked of: `refunds` is the red
 * test of `refund` under `--function refund`, and a pin of it when no change
 * is named; `rates` pins `rate`, the neighbour package b's `uses fee` shares
 * with `fee`.
 */

export const TESTS = `${PAY_TEST}
it('refunds', () => {
  expect(refund(2)).toBe(-2);
});

it('rates', () => {
  expect(rate()).toBe(2);
});
`;
export const PAY = 'packages/a/src/pay.ts';
export const RATE = 'packages/a/src/rate.ts';
export const SPLIT = 'packages/a/src/split.ts';
export const OWN = 'packages/a/src/pay.test.ts';

/** {@link INDEX} with `refunds` (case 2) and `rates` (case 3) recorded, each entering what `entered` says. */
export function recorded(entered: { readonly refunds?: string; readonly rates?: string }, ends: { readonly refunds?: boolean | null; readonly rates?: boolean } = {}): GrowIndex {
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

export interface Verdict {
  verdict: 'accepted' | 'rejected';
  reason?: string;
  id: string;
  test: { file: string; name: string };
  region: { name: string; move: string };
  attempts?: string[];
  over?: { other: string[] } | { unknown: string };
  body?: { unread: string } | { line: number; end: number };
  before: Record<string, number>;
  after: Record<string, number>;
}

/** The helpers a test file of `grow --closes` asks with, over checkouts its tests share. */
export function growClosesFixture() {
  const fixture = growFixture();
  const { grow } = fixture;
  /**
   * A checkout whose records name their commit with a runs record beside each, so a recorded end can be placed over the
   * text the checkout holds, unless `ran` is turned off, each laid on {@link INDEX} as the mainline's record unless `base` says otherwise.
   */
  const checkout = (options: GrowCheckout = {}): Promise<string> => fixture.checkout({ ran: true, base: INDEX, ...options });

  /** The id `grow` gives a region before any test closes it. */
  const idOf = async (name: string, ...area: string[]): Promise<string> => {
    const { out } = await grow(await checkout(), ...area, '--format', 'json');
    const row = (JSON.parse(out) as { unguarded: { id: string; name: string; region: string }[] }).unguarded.find((one) => one.name === name && one.region === 'function');
    return row!.id;
  };

  const closesIn = async (root: string, argv: readonly string[]): Promise<{ code: number; verdict: Verdict; err: string }> => {
    const { code, out, err } = await grow(root, ...argv, '--format', 'json');
    return { code, err, verdict: JSON.parse(out === '' ? 'null' : out) as Verdict };
  };

  const closes = async (index: GrowIndex, argv: readonly string[], attempts?: GrowCheckout['attempts'], options: GrowCheckout = {}): Promise<{ code: number; verdict: Verdict; err: string }> =>
    closesIn(await checkout({ suites: { unit: index }, payTest: TESTS, ...(attempts === undefined ? {} : { attempts }), ...options }), argv);

  return { checkout, grow, idOf, closes, closesIn };
}
