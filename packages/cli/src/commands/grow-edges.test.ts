// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { INDEX, block, growFixture, type GrowIndex } from './grow.fixture.js';

const { checkout, grow } = growFixture();

/**
 * An `integration` record beside `unit`'s: its own case `refunds` enters the
 * module, `pay` and `refund`; a case that stopped leaves `pay`'s branch and
 * `other` not known;
 * and `table` ran only while its module loaded.
 */
const INTEGRATION: GrowIndex = {
  tests: [
    { id: 'r', file: 'packages/a/src/pay.test.ts', name: 'refunds', stopped: false },
    { id: 's', file: 'packages/a/src/pay.test.ts', name: 'stops', stopped: true },
  ],
  modules: [
    { file: 'packages/a/src/pay.ts', blocks: [block('', 1, 15, [0], 'module', 'module'), block('pay', 1, 3, [0]), block('pay', 2, 2, [], 'branch', 'if#0/else'), block('refund', 12, 14, [0])] },
    { file: 'packages/a/src/table.ts', blocks: [{ ...block('table', 1, 3, []), loaded: true }] },
    { file: 'packages/b/src/other.ts', blocks: [block('other', 1, 3, [])] },
  ],
};

interface Answer {
  readonly read: readonly string[];
  readonly unguarded: readonly { readonly kind: string; readonly name: string; readonly region: string; readonly reach?: string; readonly role: string; readonly move: string }[];
  readonly toRead: readonly { readonly name: string; readonly region: string; readonly own: number; readonly tests: readonly string[] }[];
  readonly tests: readonly { readonly name: string }[];
  readonly unrecorded: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

const json = async (root: string, ...argv: string[]): Promise<Answer> => {
  const { code, out, err } = await grow(root, ...argv, '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return JSON.parse(out) as Answer;
};

describe('variance grow, across suites', () => {
  it('reads every declared suite, unit first, joins what they say of a region, and names the suite with no record', async () => {
    const root = await checkout({ suites: { integration: INTEGRATION, unit: INDEX, e2e: null } });
    const area = ['--file', 'packages/a/src/pay.ts,packages/a/src/table.ts,packages/b/src/other.ts', '--function', 'pay'];
    const answer = await json(root, ...area, '--limit', '1');

    expect(answer.read).toEqual(['unit', 'integration']);
    expect(answer.refused).toEqual([{ suite: 'e2e', reason: expect.stringContaining('nothing is recorded') }]);
    expect(answer.toRead.map((row) => [row.name, row.region, row.tests])).toEqual([['pay', 'function', ['t1']], ['', 'module', ['t2']], ['refund', 'function', ['t2']]]);
    expect(answer.tests.map((test) => test.name)).toEqual(['charges', 'refunds']);
    expect(answer.toRead[0]).toEqual(expect.objectContaining({ name: 'pay', own: 2, foreign: { files: 0, cases: 0 } }));
    const cut = await grow(root, ...area, '--limit', '1');
    expect(cut.out).toMatch(/^ {2}packages\/a\/src\/pay\.ts:1-3 pay, package a, touched, 2 own cases: t1 and 1 more; --limit widens it$/mu);
    expect(answer.unguarded).toEqual([
      expect.objectContaining({ name: 'fee', kind: 'foreign-only', role: 'area' }),
      expect.objectContaining({ name: 'table', kind: 'loaded-only', reach: 'loaded' }),
      expect.objectContaining({ name: 'pay', region: 'branch', kind: 'unknown', reach: 'hole', role: 'touched', move: 'red' }),
      expect.objectContaining({ name: 'other', kind: 'unknown', reach: 'unknown' }),
    ]);
    const { out } = await grow(root, ...area);
    expect(out).toContain('    run only while its module loaded, never called by a case\n');
    expect(out).toContain('\nUnknown: the record cannot say whether any test runs it.');
    expect(out).toContain('    the record says hole\n');
    expect(out).toContain('\nNot read: e2e: nothing is recorded');
  });

  it('reads only the suite asked for, and refuses it when it has no record', async () => {
    const root = await checkout({ suites: { unit: INDEX, integration: null } });

    expect((await json(root, '--file', 'packages/a/src/pay.ts', '--suite', 'unit')).read).toEqual(['unit']);
    const refused = await grow(root, '--file', 'packages/a/src/pay.ts', '--suite', 'integration');
    expect(refused.code).not.toBe(0);
    expect(refused.err).toContain('nothing is recorded');
  });

  it('refuses a function no suite records once, naming each function once and how to see every region', async () => {
    const root = await checkout({ suites: { integration: INTEGRATION, unit: INDEX } });
    const { code, err } = await grow(root, '--file', 'packages/a/src/pay.ts', '--function', 'nope');

    expect(code).not.toBe(0);
    expect(err).toContain('`nope` is not a recorded function or scope of `packages/a/src/pay.ts`. It has fee, pay, refund. Ask with --file alone to see every region.');
    expect(err).not.toContain('--line');
  });

  it('refuses when no declared suite has a record', async () => {
    const root = await checkout({ suites: { unit: null, integration: null } });
    const { code, err } = await grow(root, '--file', 'packages/a/src/pay.ts');

    expect(code).not.toBe(0);
    expect(err).toContain('none of the suites it declares, "integration", "unit", has a per-case index');
  });

  it('reads the one record of a repository that declares no suites', async () => {
    const root = await checkout({ undeclared: true });

    expect((await json(root, '--file', 'packages/a/src/pay.ts')).toRead.map((row) => row.name)).toEqual(['pay']);
  });
});

describe('variance grow, over a diff and an area', () => {
  it('takes the regions the diff changed as the touched ones', async () => {
    const root = await checkout({ refundEdited: true });
    const answer = await json(root, '--since', 'HEAD~1');

    expect(answer.unguarded).toEqual([
      expect.objectContaining({ name: 'refund', role: 'touched', move: 'red' }),
      expect.objectContaining({ name: 'fee', role: 'area', move: 'none' }),
      expect.objectContaining({ name: 'pay', region: 'branch', role: 'area', move: 'none' }),
    ]);
  });

  it('reads every changed file, and names the ones no record holds on one line', async () => {
    const root = await checkout({ refundEdited: true });
    const answer = await json(root, '--since', 'HEAD~1');
    const { out } = await grow(root, '--since', 'HEAD~1');

    expect(answer).not.toHaveProperty('unindexed');
    expect(answer.unrecorded).toEqual(['packages/a/README.md']);
    expect(out).toContain('\n1 asked file no record holds: packages/a/README.md\n');
  });

  it('cuts the files no record holds at the limit, and says how many more', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', 'packages/a/src/table.ts,packages/a/src/gone.ts,packages/b/src/use.test.ts', '--limit', '1');

    expect(out).toContain('\n2 asked files no record holds: packages/a/src/gone.ts and 1 more; --limit widens it\n');
  });

  it('touches the module under a diff only by a line outside every function in it', async () => {
    const suites = { unit: INDEX, integration: INTEGRATION };
    const inside = await json(await checkout({ suites, refundEdited: true }), '--since', 'HEAD~1');
    const outside = await json(await checkout({ suites, moduleEdited: true }), '--since', 'HEAD~1');
    const module = (answer: Answer) => answer.toRead.find((row) => row.region === 'module') as { readonly role?: string } | undefined;

    expect(module(inside)?.role).toBe('neighbour');
    expect(module(outside)?.role).toBe('touched');
  });

  it('refuses when no record holds any asked file, saying why', async () => {
    const root = await checkout();
    const { code, err } = await grow(root, '--file', 'packages/a/src/table.ts');

    expect(code).not.toBe(0);
    expect(err).toContain('`packages/a/src/table.ts` is not in the index at');
  });

  it('refuses a diff that changed nothing', async () => {
    const root = await checkout();
    const { code, err } = await grow(root, '--since', 'HEAD');

    expect(code).not.toBe(0);
    expect(err).toContain('nothing has changed since `HEAD`');
  });

  it('names an asked file no record holds, and keeps a test file whose cases it declares out of that list', async () => {
    const root = await checkout();
    const answer = await json(root, '--file', 'packages/a/src/table.ts,packages/b/src/use.test.ts');
    const { out } = await grow(root, '--file', 'packages/a/src/table.ts,packages/b/src/use.test.ts');

    expect(answer.unrecorded).toEqual(['packages/a/src/table.ts']);
    expect(out).toContain('\n1 asked file no record holds: packages/a/src/table.ts\n');
  });

  it.each([
    [['--since', ''], '`--since` takes a ref'],
    [[], 'grow needs `--file <path>` or `--since <ref>`'],
    [['--since', 'HEAD', '--function', 'pay'], '`--since` and `--function` are alternatives'],
    [['--file', 'packages/a/src/pay.ts', '--format', 'xml'], '--format must be text or json, not `xml`'],
  ])('refuses %j', async (argv, said) => {
    const root = await checkout();
    const { code, err } = await grow(root, ...argv);

    expect(code).not.toBe(0);
    expect(err).toContain(said);
  });
});
