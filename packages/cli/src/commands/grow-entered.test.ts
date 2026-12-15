// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { quoted } from '../direct-call.js';
import { INDEX, block, growFixture } from './grow.fixture.js';

const { checkout, grow } = growFixture();

/** An `e2e` journey, `pays and refunds`, that enters `refund` and `rate` and stops before it finishes; `browses` enters nothing. */
const JOURNEY = {
  tests: [
    { id: 'j', file: 'e2e/pay.spec.ts', name: 'pays and refunds', stopped: true },
    { id: 'k', file: 'e2e/pay.spec.ts', name: 'browses', stopped: false },
  ],
  modules: [
    { file: 'packages/a/src/pay.ts', blocks: [block('pay', 1, 3, []), block('fee', 5, 10, []), block('refund', 12, 14, [0])] },
    { file: 'packages/a/src/rate.ts', blocks: [block('rate', 1, 3, [0])] },
  ],
};

/** Each listed function as `file:line name`, in the order `grow` lists them. */
async function listed(root: string, ...argv: string[]): Promise<readonly string[]> {
  const { code, out, err } = await grow(root, ...argv, '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return (JSON.parse(out) as { functions: { file: string; startLine: number; name: string }[] }).functions.map((one) => `${one.file}:${one.startLine} ${one.name}`);
}

describe('variance grow --entered-by a test file, a case or a journey', () => {
  it('lists the functions the cases of a test file, one case, or a journey entered, and no other', async () => {
    const root = await checkout({ suites: { unit: INDEX, e2e: JOURNEY } });
    expect(await listed(root, '--entered-by', 'packages/a/src/pay.test.ts')).toEqual(['packages/a/src/pay.ts:1 pay', 'packages/a/src/split.ts:1 split', 'packages/a/src/split.ts:2 split/map.arg0']);
    expect(await listed(root, '--entered-by', 'packages/b/src/use.test.ts:uses fee')).toEqual(['packages/a/src/pay.ts:5 fee', 'packages/a/src/rate.ts:1 rate']);
    expect(await listed(root, '--entered-by', 'e2e/pay.spec.ts')).toEqual(['packages/a/src/pay.ts:12 refund', 'packages/a/src/rate.ts:1 rate']);
  });

  it('says how many cases it read, and names the case whose run the record holds only up to where it stopped', async () => {
    const root = await checkout({ suites: { unit: INDEX, e2e: JOURNEY } });
    const { code, out } = await grow(root, '--entered-by', 'e2e/pay.spec.ts');
    expect(code).toBe(0);
    expect(out).toContain('Functions 2 cases of e2e/pay.spec.ts entered, longest first: 2 of 2.');
    // The journey is the test to judge what it entered, though `uses fee` ran `rate` too.
    expect(out).toContain(`  (cd ${quoted(root)} && variance proves --file e2e/pay.spec.ts --source packages/a/src/rate.ts -- <command>)`);
    expect(out).toContain('Not read: 1 case stopped before it finished, so the record holds its run only up to there: e2e/pay.spec.ts > pays and refunds.');
  });

  it('names the case a loose name chose', async () => {
    const root = await checkout({ suites: { unit: INDEX, e2e: JOURNEY } });
    const { code, out } = await grow(root, '--entered-by', 'packages/b/src/use.test.ts:FEE');
    expect([code, out]).toEqual([0, expect.stringContaining('Functions 1 case of packages/b/src/use.test.ts:uses fee entered, longest first:')]);
  });

  it('refuses a record it cannot read, and names the test asked', async () => {
    // A crossing at a depth is written in the row spelling, which the scope reader does not open.
    const deep = { ...INDEX, modules: INDEX.modules.map((module) => ({ ...module, blocks: module.blocks.map((one) => ({ ...one, crossings: one.crossings.map((crossing) => ({ ...crossing, distance: 1 })) })) })) };
    const root = await checkout({ suites: { unit: deep } });
    const { code, err } = await grow(root, '--entered-by', 'packages/a/src/pay.test.ts:charges');
    expect([code, err]).toEqual([2, expect.stringContaining('`packages/a/src/pay.test.ts:charges` was not read: the record at ')]);
  });

  it('refuses a case no record holds a run of, and names it', async () => {
    const root = await checkout();
    const { code, err } = await grow(root, '--entered-by', 'packages/a/src/pay.test.ts:refunds');
    expect(code).toBe(2);
    expect(err).toContain('No recorded test in packages/a/src/pay.test.ts has refunds in its name.');
  });

  it('refuses a test beside a file, a folder or a change, and keeps `--test` for `--closes`', async () => {
    const root = await checkout();
    for (const argv of [['--file', 'packages/a'], ['--file', 'packages/a/src/pay.ts'], ['--since', 'HEAD'], ['--function', 'fee'], ['--test', 'packages/a/src/pay.test.ts:charges']]) {
      const { code, err } = await grow(root, '--entered-by', 'packages/a/src/pay.test.ts', ...argv);
      expect([code, err.split('\n')[0]!.startsWith('`--entered-by` lists the functions a test entered')]).toEqual([2, true]);
    }
  });

  it('refuses a folder, or a name with no test file, as the test', async () => {
    const root = await checkout();
    const folder = await grow(root, '--entered-by', 'packages/a');
    expect([folder.code, folder.err]).toEqual([2, expect.stringContaining('`packages/a` is a folder: `--entered-by` takes a test file')]);
    const bare = await grow(root, '--entered-by', ':charges');
    expect([bare.code, bare.err]).toEqual([2, expect.stringContaining('`--entered-by` takes `<test file>` or `<test file>:<name>`, not `:charges`.')]);
  });
});
