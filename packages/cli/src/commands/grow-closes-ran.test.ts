// compass: variance-authority.reach
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { block, type GrowIndex } from './grow.fixture.js';
import { growClosesFixture, OWN, PAY, RATE, recorded, SPLIT, TESTS } from './grow-closes.fixture.js';

/**
 * `variance grow --closes` reads how a case ended only from a run over the
 * text the checkout holds of every file the case's footprint names: its test
 * file, the region's file and every module its newest run entered.
 */

const { checkout, idOf, closes, closesIn } = growClosesFixture();

const RED = (id: string) => ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
const PIN = (id: string) => ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`];

describe('variance grow --closes, the run its ends are read from', () => {
  it('rejects a red test as stale once the region\'s file changed since the run it failed in, and names the file', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({ refunds: 'refund' }), RED(id), [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }], { refundEdited: true });

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'stale', over: { other: [PAY] } });
    expect(code).toBe(1);
  });

  it('rejects a pin as stale once its test file changed since its run', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), PIN(id), [{ case: 'q', attempt: 1, ended: 'passed' }, { case: 'q', attempt: 2, ended: 'passed' }], { edited: { [OWN]: `${TESTS}// rates once more\n` } });

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'stale', over: { other: expect.arrayContaining([OWN]) } });
  });

  it('rejects a red test as stale when a file it entered beyond the region changed since its run', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    // `refunds` also crossed `split`, which a later commit rewrote: the region's own file is the text the run read.
    const crossing: GrowIndex = { ...index, modules: index.modules.map((one) => (one.file === SPLIT ? { file: SPLIT, blocks: [block('split', 1, 3, [0, 2]), block('split/map.arg0', 2, 2, [0])] } : one)) };
    const { verdict } = await closes(crossing, RED(id), [{ case: 'r', attempt: 1, ended: 'failed' }], { edited: { [SPLIT]: 'export function split(amount: number): number {\n  return amount / 4;\n}\n' } });

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'stale', over: { other: [SPLIT] } });
  });

  it('rejects a pin as stale, not unstable, when its failing attempt was recorded over another text', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), PIN(id), [{ case: 'q', attempt: 1, ended: 'failed' }, { case: 'q', attempt: 2, ended: 'passed' }], { edited: { [RATE]: 'export function rate(): number {\n  return 3;\n}\n' } });

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'stale', over: { other: [RATE] } });
  });

  it('rejects a red test as stale when a file it entered is gone from disk, and names it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    const crossing: GrowIndex = { ...index, modules: index.modules.map((one) => (one.file === SPLIT ? { file: SPLIT, blocks: [block('split', 1, 3, [0, 2]), block('split/map.arg0', 2, 2, [0])] } : one)) };
    const root = await checkout({ suites: { unit: crossing }, payTest: TESTS, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }] });
    await rm(join(root, SPLIT));
    const { verdict } = await closesIn(root, RED(id));

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'stale', over: { other: [SPLIT] } });
  });

  it('says a red test is unknown when no runs record places its run', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), RED(id), [{ case: 'r', attempt: 1, ended: 'failed' }], { ran: undefined });

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', over: { unknown: expect.stringContaining('the record names no commit') } });
  });

  it('accepts a red test whose files are the texts its run read, and says nothing of another text', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), RED(id), [{ case: 'r', attempt: 1, ended: 'failed' }], { edited: { 'packages/b/src/other.ts': 'export function other(): number {\n  return 2;\n}\n' } });

    expect(verdict).toMatchObject({ verdict: 'accepted' });
    expect(verdict.over).toBeUndefined();
  });
});
