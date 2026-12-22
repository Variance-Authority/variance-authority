// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { describe, expect, it } from 'vitest';
import { block, INDEX, PAY as PAY_TEXT, type GrowIndex } from './grow.fixture.js';
import { growClosesFixture, OWN, PAY, recorded, SPLIT, TESTS } from './grow-closes.fixture.js';

/**
 * `variance grow --closes` against the base the change was laid on: the region
 * stands as that record says it, whatever the change's own record holds, and a
 * base that does not say is refused, never read as unguarded.
 */

const { checkout, grow, idOf, closes, closesIn } = growClosesFixture();

/** Where `pay.ts` is renamed to by a commit after the base's. */
const CHARGE = 'packages/a/src/charge.ts';

/** Both attempts of `refunds` failed, as a red test's do. */
const FAILED = [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }];

/** {@link INDEX} with `refund` entered by these crossings. */
const crossed = (crossings: readonly { readonly test: number; readonly distance: number; readonly overwritten?: true }[]): GrowIndex => ({
  ...INDEX,
  modules: [{ ...INDEX.modules[0]!, blocks: INDEX.modules[0]!.blocks.map((one) => (one.name === 'refund' ? { ...block('refund', 12, 14, []), crossings } : one)) }, ...INDEX.modules.slice(1)],
} as GrowIndex);

/** {@link INDEX} with `refund` entered by the cases at these indexes. */
const entering = (cases: readonly number[]): GrowIndex => crossed(cases.map((test) => ({ test, distance: 0 })));

describe('variance grow --closes, the base the change was laid on', () => {
  it('accepts either of two own cases the change added to one region, whichever is claimed, as neither entered it on the base', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    // `refunds again` enters `refund` too, and the base record the change was laid on shows no own case entering it.
    const twice: GrowIndex = {
      tests: [...index.tests, { id: 'g', file: OWN, name: 'refunds again', stopped: true }],
      modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name === 'refund' ? block('refund', 12, 14, [2, 4]) : one)) }, ...index.modules.slice(1)],
    };
    const failed = (one: string) => [{ case: one, attempt: 1, ended: 'failed' as const }, { case: one, attempt: 2, ended: 'failed' as const }];
    const root = await checkout({ suites: { unit: twice }, attempts: [...failed('r'), ...failed('g')], payTest: `${TESTS}\nit('refunds again', () => {\n  expect(refund(3)).toBe(-3);\n});\n` });
    const claim = (name: string, line: number) => closesIn(root, ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:${name}`, '--cites', `${OWN}:${line}`]);
    const again = await claim('refunds again', 18);
    const first = await claim('refunds', 10);

    for (const { code, verdict, err } of [first, again]) {
      expect(err).toBe('');
      expect(verdict).toMatchObject({ verdict: 'accepted', id, region: { name: 'refund', move: 'red' } });
      expect(code).toBe(0);
    }
    expect(first.verdict.before).toEqual(again.verdict.before);
  });

  it('rejects a region an own case already entered on the base the change was laid on as guarded', async () => {
    const id = await idOf('refund', '--file', PAY);
    // On the base, `charges` entered `refund` too.
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'failed' }], { base: entering([0]) });

    expect(err).toBe('');
    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'guarded', id, region: { name: 'refund', kind: 'to-read' } });
    expect(code).toBe(1);
  });

  it('accepts a region only another package\'s case entered on the base: that case guards nothing of it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { base: entering([1]) });

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'refund', kind: 'foreign-only' } });
    expect(code).toBe(0);
  });

  it('counts the area before from the base record, not from the change\'s record without the claimed case', async () => {
    const id = await idOf('refund', '--file', PAY);
    // No case entered `split` on the base; on the change's record `charges` does.
    const base: GrowIndex = { ...INDEX, modules: [...INDEX.modules.slice(0, 2), { file: SPLIT, blocks: [block('split', 1, 3, []), block('split/map.arg0', 2, 2, [])] }, INDEX.modules[3]!] };
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', `${PAY},${SPLIT}`, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { base });

    expect(verdict).toMatchObject({ verdict: 'accepted', before: { 'to-read': 1, unwalked: 4 }, after: { 'to-read': 4, unwalked: 1 } });
  });

  it('refuses a region the base record holds no row of while the base\'s commit held its file, as not known to have been unguarded', async () => {
    const id = await idOf('refund', '--file', PAY);
    const base: GrowIndex = { ...INDEX, modules: [{ ...INDEX.modules[0]!, blocks: INDEX.modules[0]!.blocks.filter((one) => one.name !== 'refund') }, ...INDEX.modules.slice(1)] };
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { base });

    expect(verdict).toBeNull();
    expect(err).toContain(`unit: the base's record of ${PAY} holds no region \`refund\` joins, and the change did not write it`);
    expect(code).toBe(2);
  });

  it('refuses a region of a file a partial base did not run, as not known to have been unguarded', async () => {
    const id = await idOf('refund', '--file', PAY);
    const base: GrowIndex = { ...INDEX, modules: INDEX.modules.slice(1) };
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { base, laid: { partial: true } });

    expect(verdict).toBeNull();
    expect(err).toContain(`unit: the base ran part of the suite, and not ${PAY}`);
    expect(code).toBe(2);
  });

  it('refuses a region one suite\'s base holds unguarded while another suite\'s partial base did not run its file', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, {
      suites: { unit: recorded({ refunds: 'refund' }), integration: recorded({ refunds: 'refund' }) },
      bases: { integration: { ...INDEX, modules: INDEX.modules.slice(1) } }, laid: { partial: ['integration'] },
    });

    expect(verdict).toBeNull();
    expect(err).toContain(`integration: the base ran part of the suite, and not ${PAY}`);
    expect(code).toBe(2);
  });

  it('accepts a region of a file a whole base run never loaded: no case entered it before the change', async () => {
    const id = await idOf('refund', '--file', PAY);
    const base: GrowIndex = { ...INDEX, modules: INDEX.modules.slice(1) };
    const { code, verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { base });

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'refund', kind: 'unwalked' } });
    expect(code).toBe(0);
  });

  it('accepts a function the change wrote after the base\'s commit: the base\'s text did not hold it', async () => {
    const credit = `${PAY_TEXT}\nexport function credit(amount: number): number {\n  return amount;\n}\n`;
    const index = (enters: readonly number[]): GrowIndex => {
      const one = recorded({});
      return { ...one, modules: [{ ...one.modules[0]!, blocks: [...one.modules[0]!.blocks, block('credit', 16, 18, enters)] }, ...one.modules.slice(1)] };
    };
    const area = ['--file', PAY, '--function', 'credit'];
    const listed = JSON.parse((await grow(await checkout({ suites: { unit: INDEX }, payTest: TESTS, later: { pay: credit, suites: { unit: index([]) } } }), ...area, '--format', 'json')).out) as { unguarded: { id: string; name: string; region: string }[] };
    const id = listed.unguarded.find((row) => row.name === 'credit' && row.region === 'function')!.id;
    const root = await checkout({ suites: { unit: INDEX }, payTest: TESTS, attempts: FAILED, later: { pay: credit, suites: { unit: index([2]) } } });
    const { code, verdict } = await closesIn(root, [...area, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'credit', move: 'red' } });
    expect(code).toBe(0);
  });

  it('refuses a claim whose ledger names a base this machine does not keep, and names it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { laid: { unkept: true } });

    expect(err).toMatch(/unit: the record of main at [0-9a-f]{40} it was laid on is not kept on this machine/u);
    expect(code).toBe(2);
  });

  it('refuses a claim when one of the suites read has no base, naming that suite alone', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { suites: { unit: recorded({ refunds: 'refund' }), integration: recorded({ refunds: 'refund' }) }, laid: { bare: ['integration'] } });

    expect(err).toContain('integration: its record names no mainline record it was laid on');
    expect(err).not.toContain('unit:');
    expect(code).toBe(2);
  });

  it('refuses a claim when no record says what the change was laid on, and names what is missing', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'failed' }], { base: null });

    expect(verdict).toBeNull();
    expect(err).toContain('unit: its record names no mainline record it was laid on');
    expect(err).toContain(`whether \`${id}\` was unguarded before this change is not known`);
    expect(code).toBe(2);
  });

  it('refuses a region the base says an own case ran overwritten, as not known to have been unguarded', async () => {
    // On the base only package b's case entered `refund`, and package a's own ran it in a text an edit wrote over.
    const id = await idOf('refund', '--file', PAY);
    const base = crossed([{ test: 1, distance: 0 }, { test: 0, distance: 0, overwritten: true }]);
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { base });

    expect(verdict).toBeNull();
    expect(err).toContain(`the base's record does not say whether an own case of its package entered ${PAY} \`refund\`: it is overwritten there`);
    expect(code).toBe(2);
  });
  it('refuses a region of a file renamed since the base\'s commit, naming the path the base held it under', async () => {
    const moved = (entered: { readonly refunds?: string }): GrowIndex => {
      const one = recorded(entered);
      return { ...one, modules: [{ ...one.modules[0]!, file: CHARGE }, ...one.modules.slice(1)] };
    };
    const renamed = (entered: { readonly refunds?: string }) => checkout({ suites: { unit: INDEX }, payTest: TESTS, attempts: FAILED, later: { pay: PAY_TEXT, add: { [CHARGE]: PAY_TEXT }, drop: [PAY], suites: { unit: moved(entered) } } });
    const area = ['--file', CHARGE, '--function', 'refund'];
    const listed = JSON.parse((await grow(await renamed({}), ...area, '--format', 'json')).out) as { unguarded: { id: string; name: string; region: string }[] };
    const root = await renamed({ refunds: 'refund' });
    const id = listed.unguarded.find((row) => row.name === 'refund' && row.region === 'function')!.id;
    const { code, verdict, err } = await closesIn(root, [...area, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toBeNull();
    expect(err).toContain(`${CHARGE} was ${PAY} at the base's commit, and the base's record is read by the path the area asks`);
    expect(code).toBe(2);
  });

  it('refuses a claim read from the primary checkout\'s record in a worktree that has none of its own: nothing says what the worktree was laid on', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'refund' }) }, payTest: TESTS, attempts: FAILED });
    const linked = join(root, '.linked');
    execFileSync('git', ['worktree', 'add', '--quiet', '--detach', linked], { cwd: root });
    // Under CI nothing builds the source index implicitly; the worktree's is published as the pipeline's `variance index` step does.
    await updateSourceIndex(linked);
    const { code, verdict, err } = await closesIn(linked, ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toBeNull();
    expect(err).toContain('unit: the record read is the primary checkout\'s, and this checkout has none laid on a mainline record');
    expect(code).toBe(2);
  });
  it('accepts a region of a file the change added: the base\'s commit held no such file, so nothing guarded it', async () => {
    const credit = 'packages/a/src/credit.ts';
    const index = (enters: readonly number[]): GrowIndex => {
      const one = recorded({});
      return { ...one, modules: [...one.modules, { file: credit, blocks: [block('credit', 1, 3, enters)] }] };
    };
    const added = (enters: readonly number[]) => checkout({ suites: { unit: INDEX }, payTest: TESTS, attempts: FAILED, later: { pay: PAY_TEXT, add: { [credit]: 'export function credit(amount: number): number {\n  return amount;\n}\n' }, suites: { unit: index(enters) } } });
    const area = ['--file', credit, '--function', 'credit'];
    const listed = JSON.parse((await grow(await added([]), ...area, '--format', 'json')).out) as { unguarded: { id: string; name: string; region: string }[] };
    const id = listed.unguarded.find((row) => row.name === 'credit' && row.region === 'function')!.id;
    const { code, verdict, err } = await closesIn(await added([2]), [...area, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(err).toBe('');
    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'credit', move: 'red' } });
    expect(code).toBe(0);
  });

  it('accepts a function written in uncommitted edits on the base\'s commit: the change wrote it, committed or not', async () => {
    const credit = `${PAY_TEXT}\nexport function credit(amount: number): number {\n  return amount;\n}\n`;
    const index = (enters: readonly number[]): GrowIndex => {
      const one = recorded({});
      return { ...one, modules: [{ ...one.modules[0]!, blocks: [...one.modules[0]!.blocks, block('credit', 16, 18, enters)] }, ...one.modules.slice(1)] };
    };
    const edited = (enters: readonly number[]) => checkout({ suites: { unit: index(enters) }, payTest: TESTS, attempts: FAILED, ranOver: { [PAY]: credit }, uncommitted: true });
    const area = ['--file', PAY, '--function', 'credit'];
    const listed = JSON.parse((await grow(await edited([]), ...area, '--format', 'json')).out) as { unguarded: { id: string; name: string; region: string }[] };
    const id = listed.unguarded.find((row) => row.name === 'credit' && row.region === 'function')!.id;
    const { code, verdict, err } = await closesIn(await edited([2]), [...area, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(err).toBe('');
    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'credit', move: 'red' } });
    expect(code).toBe(0);
  });

  it('refuses a claim when a suite the change reads holds no record: unread on the change, it is unread on the base too', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], FAILED, { suites: { unit: recorded({ refunds: 'refund' }), integration: null } });

    expect(verdict).toBeNull();
    expect(err).toContain(`the base's record does not say whether an own case of its package entered ${PAY} \`refund\``);
    expect(code).toBe(2);
  });
});
