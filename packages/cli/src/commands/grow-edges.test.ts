// compass: variance-authority.reach
import { describe, expect, it, vi } from 'vitest';
import { INDEX, PAY, block, growFixture, type GrowIndex } from './grow.fixture.js';
import { runsOnce } from './record-runs.js';

vi.mock('./record-runs.js', async (actual) => {
  const real = await actual<typeof import('./record-runs.js')>();
  return { ...real, runsOnce: vi.fn(real.runsOnce) };
});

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
  readonly unguarded: readonly { readonly kind: string; readonly name: string; readonly region: string; readonly reach?: string; readonly role: string; readonly move: string; readonly unread?: unknown }[];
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
  it('reads every declared suite, unit first, and joins what they say of a region', async () => {
    const root = await checkout({ suites: { integration: INTEGRATION, unit: INDEX } });
    const area = ['--file', 'packages/a/src/pay.ts,packages/a/src/table.ts,packages/b/src/other.ts', '--function', 'pay'];
    const answer = await json(root, ...area, '--limit', '1');

    expect(answer.read).toEqual(['unit', 'integration']);
    expect(answer.refused).toEqual([]);
    expect(answer.toRead.map((row) => [row.name, row.region, row.tests])).toEqual([['pay', 'function', ['t1']], ['', 'module', ['t2']], ['refund', 'function', ['t2']]]);
    expect(answer.tests.map((test) => test.name)).toEqual(['charges', 'refunds']);
    expect(answer.toRead[0]).toEqual(expect.objectContaining({ name: 'pay', own: 2, foreign: { files: 0, cases: 0 } }));
    const cut = await grow(root, ...area, '--limit', '1');
    expect(cut.out).toMatch(/^ {2}packages\/a\/src\/pay\.ts:1-3 pay, package a, touched, 2 own cases: t1 and 1 more; --limit widens it$/mu);
    expect(answer.unguarded).toEqual([
      expect.objectContaining({ name: 'pay', region: 'branch', kind: 'unwalked', reach: 'hole', role: 'touched', move: 'red' }),
      expect.objectContaining({ name: 'fee', kind: 'foreign-only', role: 'area' }),
      expect.objectContaining({ name: 'table', kind: 'loaded-only', reach: 'loaded' }),
      expect.objectContaining({ name: 'other', kind: 'unknown', reach: 'unknown' }),
    ]);
    const { out } = await grow(root, ...area);
    expect(out).toContain('    run only while its module loaded, never called by a case\n');
    expect(out).toContain('\nUnknown: the record cannot say whether any test runs it.');
    expect(out).toContain('    no case runs it; a case that could have reached it stopped before it\n');
    expect(out).not.toContain('the record says hole');
  });

  it('says a region no read suite runs from its own package is unknown while a suite was not read, naming it', async () => {
    const root = await checkout({ suites: { unit: INDEX, integration: null } });
    const answer = await json(root, '--file', 'packages/a/src/pay.ts');
    const { out } = await grow(root, '--file', 'packages/a/src/pay.ts');

    expect(answer.refused).toEqual([{ suite: 'integration', reason: expect.stringContaining('nothing is recorded') }]);
    expect(out).toContain('\nNot read: integration: nothing is recorded');
    expect(answer.toRead.map((row) => row.name)).toEqual(['pay']);
    expect(answer.unguarded.find((row) => row.name === 'refund')).toEqual(expect.objectContaining({ kind: 'unknown', unread: { suites: ['integration'], kind: 'unwalked' } }));
    expect(answer.unguarded.map((row) => row.kind)).toEqual(['unknown', 'unknown', 'unknown']);
    expect(out).not.toContain('\nUnguarded:');
    expect(out).not.toContain('unguarded: none');
    expect(out.split('\n')[2]).toBe('unguarded: 3 unknown, listed below.');
    expect(out).toContain('\nUnknown: the record cannot say whether any test runs it. A run recorded over this text would.\nNo line of 3 of them was read from integration: ask again with --suite <the suite the test is written in>, which reads that suite alone, to place each. If that suite is one named here, run it first so its record measures the file.\n');
    expect(out).toMatch(/ unknown function refund, package a, area, pin\n {4}no case runs it in the records read; no line of it was read from integration, whose cases may run it\n/u);
  });

  it('opens with the count of unknown rows, and names no suite, when every suite was read and the record still cannot place them', async () => {
    const root = await checkout({ suites: { integration: INTEGRATION, unit: INDEX } });
    const { out } = await grow(root, '--file', 'packages/b/src/other.ts');

    expect(out.split('\n')[2]).toBe('unguarded: 1 unknown, listed below.');
    expect(out).toContain(' unknown function other, ');
  });

  it('says a region unknown, naming the suite, when another suite loaded its file without instrumenting it', async () => {
    const bare: GrowIndex = { tests: [{ id: 'r', file: 'packages/a/src/pay.test.ts', name: 'refunds', stopped: false }], modules: [{ file: 'packages/a/src/pay.ts', blocks: [] }] };
    const root = await checkout({ suites: { unit: INDEX, integration: bare } });
    const answer = await json(root, '--file', 'packages/a/src/pay.ts') as Answer & { readonly uninstrumented: readonly string[] };
    const { out } = await grow(root, '--file', 'packages/a/src/pay.ts');

    expect(answer.read).toEqual(['unit', 'integration']);
    expect(answer.toRead.map((row) => row.name)).toEqual(['pay']);
    expect(answer.unguarded.find((row) => row.name === 'refund')).toEqual(expect.objectContaining({ kind: 'unknown', unread: { suites: ['integration'], kind: 'unwalked' } }));
    expect(answer.unguarded.map((row) => row.kind)).toEqual(['unknown', 'unknown', 'unknown']);
    expect(answer.uninstrumented).toEqual([]);
    expect(out).toContain('    no case runs it in the records read; no line of it was read from integration, whose cases may run it\n');
    expect(out.split('\n')[2]).toBe('unguarded: 3 unknown, listed below.');
    const narrowed = await json(root, '--file', 'packages/a/src/pay.ts', '--suite', 'unit');
    expect(narrowed.unguarded.map((row) => row.kind)).not.toContain('unknown');
    // integration has a record that measured no line of the file; asking with --suite reads unit alone, which places every row.
    expect(out).toContain('ask again with --suite');
  });

  it('says a region unknown, naming the suite, when that suite\'s record predates its file', async () => {
    // `unit` was made before `tip.ts` existed; `integration`, made after, holds `tip`, which no case entered.
    const later = {
      pay: PAY.replace('  return -amount;', '  return 0 - amount;'),
      add: { 'packages/a/src/tip.ts': 'export function tip(): number {\n  return 1;\n}\n' },
      suites: { integration: { tests: [{ id: 'r', file: 'packages/a/src/pay.test.ts', name: 'refunds', stopped: false }], modules: [{ file: 'packages/a/src/tip.ts', blocks: [block('tip', 1, 3, [])] }] } },
    };
    const root = await checkout({ suites: { unit: INDEX, integration: null }, later });
    const answer = await json(root, '--file', 'packages/a/src/tip.ts');

    expect(answer.read).toEqual(['unit', 'integration']);
    expect(answer.unguarded).toEqual([expect.objectContaining({ name: 'tip', kind: 'unknown', unread: { suites: ['unit'], kind: 'unwalked' } })]);
  });

  it('pairs a region across suites recorded at different commits through the diff, not by its address alone', async () => {
    // `integration` ran after a branch was written above `fee`'s: the old branch is now `if#1`, and the new one took `if#0`.
    const fee = ['export function fee(amount: number): number {', '  if (amount < 0) {', '    return 2;', '  }', '  if (amount > 10) {', '    return 1;', '  }', '  return 0;', '}'];
    const lines = PAY.split('\n');
    const later: GrowIndex = {
      tests: [{ id: 'r', file: 'packages/a/src/pay.test.ts', name: 'refunds', stopped: false }],
      modules: [{ file: 'packages/a/src/pay.ts', blocks: [block('fee', 5, 13, [0]), block('fee', 6, 8, [], 'branch', 'if#0/then'), block('fee', 9, 11, [0], 'branch', 'if#1/then')] }],
    };
    const root = await checkout({ suites: { unit: INDEX, integration: null }, later: { pay: [...lines.slice(0, 4), ...fee, ...lines.slice(10)].join('\n'), suites: { integration: later } } });
    const answer = await json(root, '--file', 'packages/a/src/pay.ts', '--function', 'fee');

    expect(answer.read).toEqual(['unit', 'integration']);
    // The branch both suites ran is one region: its own case reads it. The branch only `integration`'s text holds, no case ran.
    expect(answer.unguarded.filter((row) => row.name === 'fee').map((row) => [row.region, row.kind])).toEqual([['continuation', 'foreign-only'], ['branch', 'unwalked']]);
    expect(answer.toRead.filter((row) => row.name === 'fee').map((row) => [row.region, row.own])).toEqual([['function', 1]]);
  });

  it('frames a file by the first suite that recorded it, so later suites cut at one other commit join on it', async () => {
    // `unit` holds only `split.ts`; `integration` and `e2e` both ran later, over the same text of `pay.ts`.
    const splitOnly: GrowIndex = { tests: [INDEX.tests[0]!], modules: [INDEX.modules[2]!] };
    const ran = (id: string, name: string): GrowIndex => ({
      tests: [{ id, file: 'packages/a/src/pay.test.ts', name, stopped: false }],
      modules: [{ file: 'packages/a/src/pay.ts', blocks: [block('pay', 1, 3, [0]), block('refund', 12, 14, [])] }],
    });
    const later = { pay: PAY.replace('  return -amount;', '  return 0 - amount;'), suites: { integration: ran('r', 'refunds'), e2e: ran('e', 'checks out') } };
    const root = await checkout({ suites: { unit: splitOnly, integration: null, e2e: null }, later });
    const answer = await json(root, '--file', 'packages/a/src/pay.ts');

    expect(answer.read).toEqual(['unit', 'integration', 'e2e']);
    expect(answer.toRead.map((row) => [row.name, row.own, row.tests.length])).toEqual([['pay', 2, 2]]);
    expect(answer.unguarded.filter((row) => row.name === 'refund').map((row) => row.kind)).toEqual(['unwalked']);
  });

  it('joins a region the frame lacks across later suites cut at one commit', async () => {
    // `tip` was written after `unit` ran; `integration` and `e2e` both ran at that later commit, and only `integration`'s own case entered it.
    const tip = ['export function tip(amount: number): number {', '  return amount;', '}', ''];
    const at = (id: string, name: string, entered: readonly number[]): GrowIndex => ({
      tests: [{ id, file: 'packages/a/src/pay.test.ts', name, stopped: false }],
      modules: [{ file: 'packages/a/src/pay.ts', blocks: [block('pay', 1, 3, []), block('tip', 16, 18, entered)] }],
    });
    const later = { pay: `${PAY}${tip.join('\n')}`, suites: { integration: at('r', 'tips', [0]), e2e: at('e', 'checks out', []) } };
    const root = await checkout({ suites: { unit: INDEX, integration: null, e2e: null }, later });
    const answer = await json(root, '--file', 'packages/a/src/pay.ts');

    expect(answer.read).toEqual(['unit', 'integration', 'e2e']);
    expect(answer.toRead.filter((row) => row.name === 'tip').map((row) => [row.name, row.own])).toEqual([['tip', 1]]);
    expect(answer.unguarded.filter((row) => row.name === 'tip')).toEqual([]);
  });

  it('names a file the run loaded without instrumenting, and refuses an area of only such files', async () => {
    const bare: GrowIndex = { tests: INDEX.tests, modules: [{ file: 'packages/a/src/table.ts', blocks: [] }, INDEX.modules[2]!] };
    const root = await checkout({ suites: { unit: bare } });
    const answer = await json(root, '--file', 'packages/a/src/table.ts,packages/a/src/split.ts') as Answer & { readonly uninstrumented: readonly string[] };
    const { out } = await grow(root, '--file', 'packages/a/src/table.ts,packages/a/src/split.ts');

    expect(answer.uninstrumented).toEqual(['packages/a/src/table.ts']);
    expect(answer.unrecorded).toEqual([]);
    expect(out).toContain('\n1 asked file the run loaded but did not instrument: packages/a/src/table.ts\n');
    const alone = await grow(root, '--file', 'packages/a/src/table.ts');
    expect(alone.code).not.toBe(0);
    expect(alone.err).toContain('`packages/a/src/table.ts` is not instrumented');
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

  it('refuses when every suite refuses, not all for want of a record, naming each suite and its reason', async () => {
    const root = await checkout({ suites: { unit: INDEX, integration: null }, unreadCommit: true });
    const { code, err } = await grow(root, '--file', 'packages/a/src/table.ts');

    expect(code).toBe(2);
    const [unit, integration] = err.split('\n');
    expect(unit).toMatch(/^unit: `packages\/a\/src\/table\.ts` is not in the record at `.+`, and git could not read ffffffffffff, the commit that record was made at/u);
    expect(integration).toMatch(/^integration: nothing is recorded in `.+`: no run left a per-case index in `.+`, so no case can be named\.$/u);
  });

  it('reads the one record of a repository that declares no suites', async () => {
    const root = await checkout({ undeclared: true });

    expect((await json(root, '--file', 'packages/a/src/pay.ts')).toRead.map((row) => row.name)).toEqual(['pay']);
  });

  it('says a region only a foreign case entered unknown while an own case ran it overwritten, from a test file nothing else names', async () => {
    // `fees`, of package a, ran `fee` in a text an edit wrote over: the record cannot say whether it entered.
    const overwritten = { test: 2, distance: 0, overwritten: true as const };
    const index = {
      tests: [...INDEX.tests, { id: 'f', file: 'packages/a/src/fee.test.ts', name: 'fees', stopped: false }],
      modules: INDEX.modules.map((module) => module.file !== 'packages/a/src/pay.ts' ? module : {
        ...module,
        blocks: module.blocks.map((one) => one.name === 'fee' && one.kind === 'function' ? { ...one, crossings: [...one.crossings, overwritten] } : one),
      }),
    } as GrowIndex;
    const root = await checkout({ suites: { unit: index } });
    const { code, out } = await grow(root, '--file', 'packages/a/src/pay.ts');

    expect(code).toBe(0);
    expect(out).toContain('\n  ee6c9d5de7 packages/a/src/pay.ts:5-10 unknown function fee, package a, area, pin\n    the record says overwritten\n');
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

  it('names every asked file no record holds, whatever the limit, after one count', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', 'packages/a/src/table.ts,packages/a/src/gone.ts,packages/b/src/use.test.ts,packages/a/src/split.ts', '--limit', '1');

    expect(out).toContain('\n2 asked files no record holds: packages/a/src/gone.ts, packages/a/src/table.ts\n');
    expect(out).not.toContain('more; --limit widens it\n\n');
  });

  it('cites the nearest own tests, not the first by file name', async () => {
    const near: GrowIndex = {
      tests: [
        { id: 'f', file: 'packages/a/src/aa.test.ts', name: 'far', stopped: false },
        { id: 'c', file: 'packages/a/src/pay.test.ts', name: 'charges', stopped: false },
      ],
      modules: [{ file: 'packages/a/src/pay.ts', blocks: [{ ...block('pay', 1, 3, []), crossings: [{ test: 0, distance: 3 }, { test: 1, distance: 0 }] }] }],
    };
    const answer = await json(await checkout({ suites: { unit: near } }), '--file', 'packages/a/src/pay.ts', '--limit', '1');

    expect(answer.tests.map((test) => test.name)).toEqual(['charges']);
  });

  it('reads no run history: it prints none', async () => {
    const root = await checkout();
    vi.mocked(runsOnce).mockClear();
    await json(root, '--file', 'packages/a/src/pay.ts');

    expect(runsOnce).not.toHaveBeenCalled();
  });

  it('touches the module under a diff only by a line outside every function in it', async () => {
    const suites = { unit: INDEX, integration: INTEGRATION };
    const inside = await json(await checkout({ suites, refundEdited: true }), '--since', 'HEAD~1');
    const outside = await json(await checkout({ suites, moduleEdited: true }), '--since', 'HEAD~1');
    const module = (answer: Answer) => answer.toRead.find((row) => row.region === 'module') as { readonly role?: string } | undefined;

    expect(module(inside)?.role).toBe('neighbour');
    expect(module(outside)?.role).toBe('touched');
  });

  it('says the changed lines no recorded region holds, as unknown, in text and JSON', async () => {
    // `unit`'s record of `pay.ts` has no module region, so the constant written on line 11 lands in none.
    const root = await checkout({ moduleEdited: true });
    const answer = await json(root, '--since', 'HEAD~1') as Answer & { readonly unplaced: unknown };
    const { out } = await grow(root, '--since', 'HEAD~1');

    expect(answer.unplaced).toEqual([{ file: 'packages/a/src/pay.ts', lines: [{ start: 11, end: 11 }] }]);
    expect(out).toContain('\n  packages/a/src/pay.ts: changed since the record; no region of the record holds line 11\n');
  });

  it('says the part of a changed range past the last region that holds it', async () => {
    // A constant inserted after `fee`'s closing line 10 is charged to the gap, lines 10–11: `fee` holds 10, no region holds 11.
    const root = await checkout({ payEdited: PAY.replace('  return 0;\n}\n', '  return 0;\n}\nexport const VAT = 2;\n') });
    const answer = await json(root, '--since', 'HEAD~1') as Answer & { readonly unplaced: unknown };

    expect(answer.unplaced).toEqual([{ file: 'packages/a/src/pay.ts', lines: [{ start: 11, end: 11 }] }]);
  });

  it('refuses when no record holds any asked file, saying why', async () => {
    const root = await checkout();
    const { code, err } = await grow(root, '--file', 'packages/a/src/table.ts');

    expect(code).not.toBe(0);
    expect(err).toContain('`packages/a/src/table.ts` is not in the index at');
  });

  it('refuses a diff that changed only a test file, naming it as one whose cases the record holds', async () => {
    const root = await checkout({ testEdited: true });
    const { code, err } = await grow(root, '--since', 'HEAD~1');

    expect(code).not.toBe(0);
    expect(err).toContain('`packages/a/src/pay.test.ts` is a test file: the record holds its 1 case, not its lines, so no region of it can be said.');
  });

  it('names a changed test file once, with its cases, beside the code the diff changed', async () => {
    const root = await checkout({ testEdited: true, payEdited: PAY.replace('  return -amount;', '  return 0 - amount;') });
    const answer = await json(root, '--since', 'HEAD~1') as Answer & { readonly testFiles: unknown };
    const { out } = await grow(root, '--since', 'HEAD~1');

    expect(answer.testFiles).toEqual([{ file: 'packages/a/src/pay.test.ts', cases: 1 }]);
    expect(answer.uninstrumented).toEqual([]);
    expect(out).toContain('\n1 asked test file, whose cases the record holds and not its lines: packages/a/src/pay.test.ts (1 case)\n');
  });

  it('refuses a diff that changed nothing', async () => {
    const root = await checkout();
    const { code, err } = await grow(root, '--since', 'HEAD');

    expect(code).not.toBe(0);
    expect(err).toContain('nothing has changed since `HEAD`');
  });

  it('names an asked file no record holds, and keeps a test file whose cases it declares out of that list', async () => {
    const root = await checkout();
    const answer = await json(root, '--file', 'packages/a/src/table.ts,packages/b/src/use.test.ts,packages/a/src/split.ts') as Answer & { readonly testFiles: unknown };
    const { out } = await grow(root, '--file', 'packages/a/src/table.ts,packages/b/src/use.test.ts,packages/a/src/split.ts');

    expect(answer.unrecorded).toEqual(['packages/a/src/table.ts']);
    expect(answer.testFiles).toEqual([{ file: 'packages/b/src/use.test.ts', cases: 1 }]);
    expect(out).toContain('\n1 asked file no record holds: packages/a/src/table.ts\n');
  });

  it.each([
    [['--since', ''], '`--since` takes a ref'],
    [[], 'grow needs `--file <path>`, `--since <ref>` or `--entered-by <test file>`'],
    [['--since', 'HEAD', '--function', 'pay'], '`--since` and `--function` are alternatives'],
    [['--file', 'packages/a/src/pay.ts', '--format', 'xml'], '--format must be text or json, not `xml`'],
  ])('refuses %j', async (argv, said) => {
    const root = await checkout();
    const { code, err } = await grow(root, ...argv);

    expect(code).not.toBe(0);
    expect(err).toContain(said);
  });
});
