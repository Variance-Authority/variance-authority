// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { block, INDEX, PAY as PAY_TEXT, type GrowIndex } from './grow.fixture.js';
import { growClosesFixture, OWN, PAY, recorded, TESTS } from './grow-closes.fixture.js';

/**
 * An edit leaves two branches of `fee` where an older record holds one: which
 * of them the recorded case ran is not known, in the area and in a claim.
 */

const { checkout, grow, closesIn } = growClosesFixture();

const SPLIT_BRANCH = PAY_TEXT.replace('    return 1;\n', '    return 2;\n  }\n  if (amount > 5) {\n    return 1;\n');

/** The record of {@link SPLIT_BRANCH}, whose second branch the cases at `second` entered. */
const after = (second: readonly number[], fee = second): GrowIndex => {
  const one = recorded({});
  return {
    ...one,
    modules: [{
      file: PAY,
      blocks: [
        block('pay', 1, 3, [0]), block('fee', 5, 13, fee),
        block('fee', 6, 8, [], 'branch', 'if#0/then'), block('fee', 9, 11, second, 'branch', 'if#1/then'),
        block('refund', 15, 17, []),
      ],
    }, ...one.modules.slice(1)],
  };
};

/** {@link INDEX} with `fee`'s one branch entered by the cases at `cases`. */
const before = (cases: readonly number[]): GrowIndex => ({
  ...INDEX,
  modules: [{ ...INDEX.modules[0]!, blocks: INDEX.modules[0]!.blocks.map((one) => (one.kind === 'branch' && one.name === 'fee' ? block('fee', 6, 8, cases, 'branch', 'if#0/then') : one)) }, ...INDEX.modules.slice(1)],
} as GrowIndex);

const AREA = ['--file', PAY, '--function', 'fee'];

interface Row { id: string; region: string; startLine: number; kind: string }

describe('variance grow over a branch an edit left two of', () => {
  it('says neither branch is run or unwalked, and names the older region it cannot place', async () => {
    const root = await checkout({ suites: { unit: null, integration: INDEX }, base: null, later: { pay: SPLIT_BRANCH, suites: { unit: after([]) } } });
    const answer = JSON.parse((await grow(root, ...AREA, '--format', 'json')).out) as { unguarded: Row[]; unsettled: unknown };
    const { out } = await grow(root, ...AREA);

    expect(answer.unguarded.filter((row) => row.region === 'branch' && row.startLine > 5).map((row) => [row.startLine, row.kind])).toEqual([[6, 'unknown'], [9, 'unknown']]);
    expect(answer.unsettled).toEqual([{ suite: 'integration', file: PAY, region: 'branch', name: 'fee', startLine: 6, endLine: 8 }]);
    expect(out).toContain(`\n  integration: a case ran ${PAY}:6-8 branch fee as recorded; the diff does not say which region it is now\n`);
    expect(out).toContain(' in the records read; a case of integration ran a region that may be it\n');
    expect(out).not.toMatch(/no line of/iu);
  });

  it.each([
    ['refuses a claim on one of them when a case ran the older branch', [1], 2],
    ['accepts it when no case ran the older branch', [], 0],
  ] as const)('%s', async (_what, cases, exits) => {
    const listed = await checkout({ later: { pay: SPLIT_BRANCH, suites: { unit: after([], [2]) } } });
    const { unguarded } = JSON.parse((await grow(listed, ...AREA, '--format', 'json')).out) as { unguarded: Row[] };
    const id = unguarded.find((row) => row.startLine === 9 && row.region === 'branch')!.id;
    const root = await checkout({
      base: before(cases), payTest: TESTS, attempts: [1, 2].map((attempt) => ({ case: 'r', attempt, ended: 'failed' as const })),
      later: { pay: SPLIT_BRANCH, suites: { unit: after([2]) } },
    });
    const { code, verdict, err } = await closesIn(root, [...AREA, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    if (cases.length > 0) {
      expect(verdict).toBeNull();
      expect(err).toContain(`unit: the change leaves unsaid which region a case ran on the base is \`fee\` at ${PAY}:9-11`);
    } else {
      expect(err).toBe('');
      expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'fee', kind: 'unwalked' } });
    }
    expect(code).toBe(exits);
  });
});
