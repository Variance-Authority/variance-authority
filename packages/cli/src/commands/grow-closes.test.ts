// compass: variance-authority.reach
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { block, INDEX, PAY as PAY_TEXT, type GrowCheckout, type GrowIndex } from './grow.fixture.js';
import { growClosesFixture, OWN, PAY, RATE, recorded, TESTS } from './grow-closes.fixture.js';

/**
 * `variance grow --closes`: whether a test written against a region `grow`
 * named closes it, read from the record alone.
 */

const { checkout, grow, idOf, closes, closesIn } = growClosesFixture();

describe('variance grow --closes', () => {
  it('rejects a test the record does not show entering the region as missing it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({ refunds: 'pay' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'missed', id, test: { file: OWN, name: 'refunds' }, region: { name: 'refund', move: 'red' } });
    expect(code).toBe(1);
  });

  it('accepts a red test that entered the region, failed and cites its assertion, and counts one unguarded region fewer', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict, err } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }]);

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
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'uncited' });
  });

  it('rejects a test that cites a line outside its own body', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:6`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'outside' });
  });

  it('rejects a red test that passes on the code as it is', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: false }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'passed' }, { case: 'r', attempt: 2, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'passing', region: { move: 'red' } });
  });

  it('says in text the one reason, that lines are as recorded, and that nothing ran', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'pay' }) }, payTest: TESTS });
    const { code, out } = await grow(root, '--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`);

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

  it('says in text each suite it could not read, beside the verdict', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'refund' }), integration: null }, payTest: TESTS, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }] });
    const { out } = await grow(root, '--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`);

    expect(out).toContain(`accepted: ${OWN} refunds closes ${id}`);
    expect(out).toContain('\nNot read: integration: nothing is recorded');
  });
});

describe('variance grow --closes, the rules', () => {
  it('refuses a region another own test already guards without the claimed one, as one no test closes', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    // `refunds again` enters `refund` too: without `refunds`, `grow` reads the region as one to read.
    const twice: GrowIndex = {
      tests: [...index.tests, { id: 'g', file: OWN, name: 'refunds again', stopped: true }],
      modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name === 'refund' ? block('refund', 12, 14, [2, 4]) : one)) }, ...index.modules.slice(1)],
    };
    const root = await checkout({ suites: { unit: twice }, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'failed' }], payTest: `${TESTS}\nit('refunds again', () => {\n  expect(refund(3)).toBe(-3);\n});\n` });
    const { code, out, err } = await grow(root, '--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`, '--format', 'json');

    expect(out).toBe('');
    expect(err).toContain(`\`${id}\` names a region to read without this test: an own test of its package already enters it, so no test closes it.`);
    expect(code).toBe(2);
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

  it('accepts as a pin a passing test of a region asked about with no change named, which entered it and passed every attempt', async () => {
    const id = await idOf('refund', '--file', PAY);
    const argv = ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
    const { code, verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: false }), argv, [{ case: 'r', attempt: 1, ended: 'passed' }, { case: 'r', attempt: 2, ended: 'passed' }]);

    expect(verdict.reason).toBeUndefined();
    expect(verdict).toMatchObject({ verdict: 'accepted', region: { name: 'refund', role: 'area', move: 'pin' }, attempts: ['passed', 'passed'] });
    expect(code).toBe(0);
  });

  it('refuses a passing test that entered an observability hole: the region\'s effect is exposed first, and only then can a test see it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const hole = PAY_TEXT.split('\n').map((line, at) => (at === 10 ? 'let refunded = 0;' : at === 12 ? '  refunded -= amount;' : line)).join('\n');
    const index = recorded({ refunds: 'refund' }, { refunds: false });
    const argv = ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
    const passed = [{ case: 'r', attempt: 1, ended: 'passed' }, { case: 'r', attempt: 2, ended: 'passed' }];
    const root = await checkout({ suites: { unit: index }, payTest: TESTS, attempts: passed, later: { pay: hole, suites: { unit: index } } });
    const { code, verdict } = await closesIn(root, argv);
    const { out } = await grow(root, ...argv);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unexposed', region: { name: 'refund', move: 'expose' } });
    expect(code).toBe(1);
    expect(out).toContain('expose: no test can see what the region does until it is exposed: return the value it writes. Expose it, then write the test.');
  });

  it('names every move a hole with several effects needs before a test can see it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const hole = PAY_TEXT.split('\n').map((line, at) => (at === 10 ? 'let refunded = 0;' : at === 12 ? '  refunded -= Date.now() + Math.random();' : line)).join('\n');
    const index = recorded({ refunds: 'refund' }, { refunds: false });
    const argv = ['--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
    const passed = [{ case: 'r', attempt: 1, ended: 'passed' }, { case: 'r', attempt: 2, ended: 'passed' }];
    const root = await checkout({ suites: { unit: index }, payTest: TESTS, attempts: passed, later: { pay: hole, suites: { unit: index } } });
    const { out } = await grow(root, ...argv);

    expect(out).toContain('expose: no test can see what the region does until it is exposed: return the value it writes; take the clock as a function argument; take the random source as a function argument. Expose it, then write the test.');
  });

  it('says a red test whose only attempt was skipped ended in a way the record does not say', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: null }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'skipped' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown' });
  });

  it('says a red test the record kept no end of is unknown, not accepted', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: null }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', region: { move: 'red' } });
  });

  it('says a pin over a record that kept no attempts is unknown, since it cannot say the case was never retried', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', region: { move: 'pin' } });
  });

  it('rejects a test the record does not hold as unrecorded', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({}), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds later`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unrecorded' });
    expect(code).toBe(1);
  });

  it('rejects a name the record does not hold as unrecorded, not as guarded, on a region an own test already enters', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'refund' }) }, payTest: TESTS });
    const argv = ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:no such case at all`, '--cites', `${OWN}:10`];
    const { code, verdict, err } = await closesIn(root, argv);

    expect(err).toBe('');
    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unrecorded', test: { name: 'no such case at all' } });
    expect(code).toBe(1);
    expect((await grow(root, ...argv)).out).toContain(`  ${PAY}:`);
    expect((await grow(root, ...argv)).out).not.toContain('undefined');
  });

  it('names the recorded case of the file whose last segment is the bare title asked, for a case recorded inside a describe', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    const described: GrowIndex = { ...index, tests: index.tests.map((test) => (test.id === 'r' ? { ...test, name: 'refund > refunds' } : test)) };
    const root = await checkout({ suites: { unit: described }, payTest: TESTS });
    const argv = ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
    const { code, out } = await grow(root, ...argv);

    expect((await closesIn(root, argv)).verdict).toMatchObject({ verdict: 'rejected', reason: 'unrecorded', near: ['refund > refunds'] });
    expect(out).toContain(`the record holds no case \`refunds\` in ${OWN}. It holds \`refund > refunds\`: a case inside a \`describe\` is named \`<describe> > <title>\`.`);
    expect(code).toBe(1);
  });

  it('names the recorded case a typo away from the name asked, when no recorded name ends in it', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    const described: GrowIndex = { ...index, tests: index.tests.map((test) => (test.id === 'r' ? { ...test, name: 'refund > refunds' } : test)) };
    const root = await checkout({ suites: { unit: described }, payTest: TESTS });
    const argv = ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refund > refuns`, '--cites', `${OWN}:10`];

    expect((await closesIn(root, argv)).verdict).toMatchObject({ verdict: 'rejected', reason: 'unrecorded', near: ['refund > refunds'] });
  });

  it('rejects another package\'s test as foreign, which leaves the region unguarded on the next grow', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({});
    const foreign: GrowIndex = { ...index, modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name === 'refund' ? block('refund', 12, 14, [1]) : one)) }, ...index.modules.slice(1)] };
    const { code, verdict } = await closes(foreign, ['--file', PAY, '--function', 'refund', '--closes', id, '--test', 'packages/b/src/use.test.ts:uses fee', '--cites', 'packages/b/src/use.test.ts:5']);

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
    const { verdict } = await closesIn(root, ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'passing', attempts: ['passed', 'passed'] });
  });

  it('says a red test expected to fail is passing when its runner passed it, though its body stopped', async () => {
    const id = await idOf('refund', '--file', PAY);
    // Playwright's `test.fail()` passes when its body throws: the record marks the body stopped and keeps the runner's end.
    const { verdict } = await closes(recorded({ refunds: 'refund' }, { refunds: true }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'passed' }]);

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

  it('refuses the id of a region that, without the claimed test, folds into the function around it', async () => {
    // `grow` named `pay`'s else branch while `charges` entered `pay`; since then `charges` stopped entering it, so
    // without `refunds`, which enters the branch alone, the branch reads as `pay` does and folds into it.
    const { out } = await grow(await checkout(), '--file', PAY, '--format', 'json');
    const id = (JSON.parse(out) as { unguarded: { id: string; name: string; region: string }[] }).unguarded.find((one) => one.name === 'pay' && one.region === 'branch')!.id;
    const index = recorded({});
    const moved: GrowIndex = {
      ...index,
      modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name !== 'pay' ? one : one.startLine === 1 ? block('pay', 1, 3, []) : block('pay', 2, 2, [2], 'branch', 'if#0/else'))) }, ...index.modules.slice(1)],
    };
    const root = await checkout({ suites: { unit: moved }, payTest: TESTS, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }] });
    const { code, err } = await grow(root, '--file', PAY, '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`);

    expect(err).toContain(`No region of this area has the id \`${id}\``);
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

describe('variance grow --closes, how a kept end counts', () => {
  it.each(['timedOut'])('accepts a red test whose runner ended it %s: a failure the runner reported', async (ended) => {
    const id = await idOf('refund', '--file', PAY);
    const { code, verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended }]);

    expect(verdict).toMatchObject({ verdict: 'accepted', region: { move: 'red' }, attempts: [ended] });
    expect(code).toBe(0);
  });

  it('says a red test whose run was interrupted is unknown: an interrupted run says nothing of the code', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'interrupted' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', attempts: ['interrupted'] });
  });

  it('says a red test whose only reported attempt was skipped is unknown, not accepted', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 2, ended: 'skipped' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown', attempts: ['unreported', 'skipped'] });
  });

  it('says a red test whose last attempt was skipped after a failure is unknown', async () => {
    const id = await idOf('refund', '--file', PAY);
    const { verdict } = await closes(recorded({ refunds: 'refund' }), ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`], [{ case: 'r', attempt: 1, ended: 'failed' }, { case: 'r', attempt: 2, ended: 'skipped' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unknown' });
  });

  it('rejects a pin whose first attempt left no row as unstable: its runner retried it', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const { verdict } = await closes(recorded({ rates: 'rate' }), ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`], [{ case: 'q', attempt: 2, ended: 'passed' }]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unstable', attempts: ['unreported', 'passed'] });
  });

  it('rejects a pin as unstable on a known failing attempt, though another suite\'s run kept no end of it', async () => {
    const id = await idOf('rate', '--file', `${PAY},${RATE}`);
    const entering = recorded({ rates: 'rate' });
    const integration: GrowIndex = { ...entering, tests: entering.tests.map((test) => (test.id === 'q' ? { ...test, id: 'q2' } : test)) };
    const root = await checkout({ suites: { unit: entering, integration }, payTest: TESTS, attempts: [{ case: 'q', attempt: 1, ended: 'failed' }, { case: 'q', attempt: 2, ended: 'passed' }] });
    const { code, verdict } = await closesIn(root, ['--file', `${PAY},${RATE}`, '--function', 'fee', '--closes', id, '--test', `${OWN}:rates`, '--cites', `${OWN}:14`]);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'unstable', region: { move: 'pin' }, runs: 2 });
    expect(code).toBe(1);
  });

  it('rejects a data-driven test, whose body cannot be placed, as uncited and not as outside', async () => {
    const id = await idOf('refund', '--file', PAY);
    const index = recorded({ refunds: 'refund' });
    const driven: GrowIndex = { ...index, tests: index.tests.map((test) => (test.id === 'r' ? { ...test, name: 'refunds 2' } : test)) };
    const root = await checkout({
      suites: { unit: driven }, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }],
      payTest: `${TESTS}\nit.each([2])('refunds %i', (amount) => {\n  expect(refund(amount)).toBe(-amount);\n});\n`,
    });
    const { code, out } = await grow(root, '--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds 2`, '--cites', `${OWN}:19`);

    expect(out).toContain(`rejected: ${OWN} refunds 2 does not close ${id}`);
    expect(out).toContain('its body cannot be placed (a data-driven case), so the cited line cannot be checked.');
    expect(code).toBe(1);
    expect((await closesIn(root, ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds 2`, '--cites', `${OWN}:19`])).verdict).toMatchObject({ reason: 'uncited' });
  });

  it('rejects a test whose file is not read as uncited, and says why the file is not read rather than that the case is data-driven', async () => {
    const id = await idOf('refund', '--file', PAY);
    const root = await checkout({ suites: { unit: recorded({ refunds: 'refund' }) }, payTest: TESTS, attempts: [{ case: 'r', attempt: 1, ended: 'failed' }] });
    await writeFile(join(root, OWN), 'version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 22\n');
    const argv = ['--file', PAY, '--function', 'refund', '--closes', id, '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
    const { code, out } = await grow(root, ...argv);
    const { verdict } = await closesIn(root, argv);

    expect(verdict).toMatchObject({ verdict: 'rejected', reason: 'uncited', body: { unread: expect.any(String) } });
    expect(out).toContain(`its file is not read (${(verdict.body as { unread: string }).unread}), so the cited line cannot be checked.`);
    expect(out).not.toContain('data-driven');
    expect(code).toBe(1);
  });
});

describe('variance grow --closes, each reason as text and exit code', () => {
  const RED = ['--file', PAY, '--function', 'refund', '--test', `${OWN}:refunds`, '--cites', `${OWN}:10`];
  const PIN = ['--file', `${PAY},${RATE}`, '--function', 'fee', '--test', `${OWN}:rates`, '--cites', `${OWN}:14`];
  const twice = (id: string, first: string, second: string) => [{ case: id, attempt: 1, ended: first }, { case: id, attempt: 2, ended: second }];
  const foreign = (): GrowIndex => {
    const index = recorded({});
    return { ...index, modules: [{ ...index.modules[0]!, blocks: index.modules[0]!.blocks.map((one) => (one.name === 'refund' ? block('refund', 12, 14, [1]) : one)) }, ...index.modules.slice(1)] };
  };
  const cases: readonly { reason: string; region: string; index: () => GrowIndex; argv: readonly string[]; attempts?: GrowCheckout['attempts']; options?: GrowCheckout; said: string; code: number }[] = [
    { reason: 'uncited', region: 'refund', index: () => recorded({ refunds: 'refund' }), argv: ['--file', PAY, '--test', `${OWN}:refunds`], said: 'it cites no line. `--cites <file>:<line>` names the assertion that reads what the region produces.', code: 1 },
    { reason: 'outside', region: 'refund', index: () => recorded({ refunds: 'refund' }), argv: ['--file', PAY, '--test', `${OWN}:refunds`, '--cites', `${OWN}:6`], said: `${OWN}:6 is outside the test, which is ${OWN}:9-11.`, code: 1 },
    { reason: 'unrecorded', region: 'refund', index: () => recorded({}), argv: ['--file', PAY, '--test', `${OWN}:refunds later`, '--cites', `${OWN}:10`], said: `the record holds no case \`refunds later\` in ${OWN}, nor one named close to it. Run it so the record holds it, named as the record names a case inside a \`describe\`: \`<describe> > <title>\`.`, code: 1 },
    { reason: 'foreign', region: 'refund', index: foreign, argv: ['--file', PAY, '--test', 'packages/b/src/use.test.ts:uses fee', '--cites', 'packages/b/src/use.test.ts:5'], said: 'it is a test of another package, and `grow` counts only the region\'s own package\'s tests.', code: 1 },
    { reason: 'unknown, red', region: 'refund', index: () => recorded({ refunds: 'refund' }, { refunds: null }), argv: RED, said: 'the record does not say it failed.', code: 1 },
    { reason: 'unknown, pin', region: 'rate', index: () => recorded({ rates: 'rate' }), argv: PIN, said: 'the record kept no end of it: no section was kept, or the runner reported nothing for the case, so whether it passes every time is not known.', code: 1 },
    { reason: 'unstable', region: 'rate', index: () => recorded({ rates: 'rate' }), argv: PIN, attempts: twice('q', 'failed', 'passed'), said: '1 of the attempts did not pass. Read 1 run that showed it entering, 2 attempts, the runner\'s retries; no other run is read.', code: 1 },
    { reason: 'passing', region: 'refund', index: () => recorded({ refunds: 'refund' }, { refunds: false }), argv: RED, attempts: twice('r', 'passed', 'passed'), said: 'a red test fails on the code as it is, and this one passed, so it pins nothing the change does.', code: 1 },
    { reason: 'unknown, red, skipped', region: 'refund', index: () => recorded({ refunds: 'refund' }), argv: RED, attempts: twice('r', 'failed', 'skipped'), said: 'the record does not say it failed: its last attempt ended `skipped`.', code: 1 },
    { reason: 'unknown, unplaced', region: 'refund', index: () => recorded({ refunds: 'refund' }), argv: RED, attempts: twice('r', 'failed', 'failed'), options: { ran: undefined }, said: 'whether its run ran over the text the checkout holds is not known: the record names no commit. Run it again so the record says.', code: 1 },
    { reason: 'stale, red', region: 'refund', index: () => recorded({ refunds: 'refund' }), argv: RED, attempts: twice('r', 'failed', 'failed'), options: { refundEdited: true }, said: `it ran over another text of ${PAY} than the checkout holds, so how it ended says nothing of the code as it is. Run it again so the record holds a run over this text.`, code: 1 },
    { reason: 'unstable, unreported', region: 'rate', index: () => recorded({ rates: 'rate' }), argv: PIN, attempts: [{ case: 'q', attempt: 2, ended: 'passed' }], said: '1 of the attempts did not pass, 1 of them retried by its runner after leaving no row.', code: 1 },
    { reason: 'accepted, red', region: 'refund', index: () => recorded({ refunds: 'refund' }), argv: RED, attempts: twice('r', 'failed', 'failed'), said: 'it entered the region and failed on the code as it is, as a red test does.', code: 0 },
  ];

  it.each(cases)('says $reason in its own words and exits $code', async ({ region, index, argv, attempts, options, said, code: expected }) => {
    const area = argv.slice(0, argv.indexOf('--test'));
    const id = await idOf(region, ...area);
    const root = await checkout({ suites: { unit: index() }, payTest: TESTS, ...(attempts === undefined ? {} : { attempts }), ...options });
    const { code, out } = await grow(root, ...area, '--closes', id, ...argv.slice(argv.indexOf('--test')));

    expect(out).toContain(said);
    expect(code).toBe(expected);
  });
});
