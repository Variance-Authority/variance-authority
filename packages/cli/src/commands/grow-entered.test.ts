// compass: variance-authority.reach
import { digestString } from '@variance-authority/core/format';
import { EXTREME } from '@variance-authority/sense/janus-policy';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { access, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { fineSites } from '../../../sense/src/janus/fine-break.js';
import { keepVerdicts, keptBreakKey } from '../../../sense/src/janus/kept.js';
import { sourceCut } from '../../../sense/src/test-selection/coverage-rows.js';
import { regionKey } from '../../../sense/src/test-selection/region-key.js';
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

/** A journey with more functions than its page shows, and both layers' current kept breaks. */
async function judgedJourney(inventory: 'complete' | 'unjudged' | 'legacy' | 'coarse' | 'coarse conflict' | 'no baseline' | 'no source read' = 'complete') {
  const file = 'packages/a/src/pay.ts';
  const late = 'packages/a/src/z.ts';
  const marker = 'unexpected-proves-run';
  const unitCase = INDEX.tests[0];
  const browserCase = { ...JOURNEY.tests[0]!, stopped: false };
  const text = [
    "import { lateHeld } from './z';",
    'export function browserHeld(n: number) {',
    '  lateHeld();',
    '  return n + 1;',
    '}',
    'export function unitHeld(n: number) {',
    '  return n + 2;',
    '}',
    'export function conditionGap(n: number) {',
    '  return n > 3;',
    '}',
    'export function callGap(n: number) {',
    '  lateHeld();',
    '  return n + 4;',
    '}',
    'export function needsReplay(n: number) {',
    '  return n > 5;',
    '}',
    ...Array.from({ length: 20 }, (_, at) => `export function pad${at}() {\n  return ${at};\n}`),
  ].join('\n');
  const modules = [
    { file, text },
    { file: late, text: 'export function lateHeld() { return 1; }\nexport function lateGap() { return 2; }\n' },
  ].map((module) => {
    const cut = sourceCut(module.text, module.file, 'presence')!;
    const functions = cut.rows.filter((row) => row.kind === 'function');
    return { ...module, cut, functions };
  });
  const suites = Object.fromEntries(([['unit', unitCase], ['e2e', browserCase]] as const).map(([suite, test]) => [suite, {
    tests: [test],
    modules: modules.map((module) => ({
      file: module.file,
      blocks: module.functions.map((row) => block(row.name, row.startLine, row.endLine, suite === 'unit' && row.name === 'browserHeld' ? [] : [0], 'function', row.path)),
    })),
  }] as const));
  const root = await checkout({ suites, later: { pay: text, add: { [late]: modules[1]!.text }, suites } });
  await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
  const writes = [
    ['browserHeld', 'bumped', 'proven', undefined],
    ['unitHeld', 'bumped', undefined, 'proven'],
    ['conditionGap', 'swapped', 'survived', 'survived'],
    ['callGap', 'bumped', 'proven', 'survived'],
    ['callGap', 'callRemoved', 'survived', 'survived'],
    ['needsReplay', 'swapped', undefined, 'survived'],
    ['lateHeld', 'bumped', 'survived', 'proven'],
    ['lateGap', 'bumped', 'survived', 'survived'],
  ] as const;
  const coarse = [
    ['browserHeld', 'returnsNothing', 'failed', undefined],
    ['unitHeld', 'returnsNothing', 'survived', 'survived'],
  ] as const;
  for (const [suite, test, at] of [['e2e', browserCase, 2], ['unit', unitCase, 3]] as const) {
    const id = { id: test.id, suite };
    const reads = modules.map((one) => ({ module: one.file, digests: [digestString(one.text)] }));
    const keyOf = (name: string, operator: string): string => {
      const { file, text, cut, functions } = modules.find((one) => one.functions.some((fn) => fn.name === name))!;
      const row = functions.find((fn) => fn.name === name)!;
      const owner = cut.blocks[row.ordinal]!;
      if (operator === 'returnsNothing') return keptBreakKey(file, { key: regionKey(row), digest: row.digest }, text, owner, operator);
      const site = fineSites(file, text, owner, functions.map((fn) => cut.blocks[fn.ordinal]!)).find((candidate) => candidate.operator === operator);
      if (site === undefined) throw new Error(`Missing ${operator} site for ${name}`);
      return keptBreakKey(file, { key: regionKey(row), digest: row.digest }, text, owner, operator, site);
    };
    const verdicts = [...writes, ...(inventory === 'coarse' || inventory === 'coarse conflict' ? coarse : [])].flatMap((entry) => {
      const [name, operator] = entry;
      const verdict = entry[at];
      return verdict === undefined ? [] : [{ key: keyOf(name, operator), test: test.name, verdict }];
    });
    const asked = verdicts.map(({ key, test }) => ({ key, test, mode: 'presence' as const }));
    if (inventory === 'unjudged' && suite === 'e2e') asked.push({ key: keyOf('browserHeld', 'callRemoved'), test: test.name, mode: 'presence' });
    const learnt = {
      deadline: 1000,
      tests: new Map([[test.name, { reads: { preconditions: [], modules: reads, case: id }, cases: 1 }]]),
      verdicts,
      ...(inventory === 'legacy' ? {} : { asked }),
    };
    const kept = {
      root, file: test.file, cwd: root, policy: EXTREME, cases: new Map([[test.name, id]]),
      command: [process.execPath, '-e', `require('node:fs').writeFileSync('${marker}', '')`],
    };
    await keepVerdicts(kept, learnt);
    if (suite === 'e2e' && (inventory === 'coarse conflict' || inventory === 'no baseline' || inventory === 'no source read')) {
      const conflict = inventory === 'coarse conflict';
      const key = keyOf('browserHeld', conflict ? 'returnsNothing' : 'callRemoved');
      const second = { key, test: test.name, mode: 'presence' as const };
      const readsForAsk = inventory === 'no baseline' ? undefined : { preconditions: [], modules: conflict ? reads : [reads[1]!], case: id };
      await keepVerdicts({ ...kept, command: ['node', 'second-runner.js'] }, {
        deadline: 1000,
        tests: new Map([[test.name, { reads: readsForAsk, cases: 1 }]]),
        asked: [second],
        verdicts: conflict ? [{ key, test: test.name, verdict: 'survived' }] : [],
      });
    }
  }
  return { root, file, marker, unitCase, browserCase };
}

describe('variance grow --entered-by a test file, a case or a journey', () => {
  it('counts current step verdicts past the function page and the break detail limit', async () => {
    const { root, file, marker, unitCase, browserCase } = await judgedJourney();
    const ask = `${browserCase.file}:${browserCase.name}`;
    const { code, err, out } = await grow(root, '--entered-by', ask, '--format', 'json', '--limit', '1');
    expect([code, err]).toEqual([0, '']);
    const answer = JSON.parse(out);
    expect(answer.functions).toHaveLength(20);
    expect(answer.total).toBe(27);
    expect(answer.functions.map((one: { name: string }) => one.name)).not.toContain('lateHeld');
    expect(answer.steps).toEqual({ held: 3, gap: 3, unknown: 21 });
    expect(answer.functions).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'browserHeld', step: { state: 'held' } }),
      expect.objectContaining({ name: 'unitHeld', step: { state: 'held' } }),
      expect.objectContaining({ name: 'callGap', step: { state: 'gap', candidates: [{ suite: 'e2e', file: browserCase.file }], moreCandidates: 1 } }),
      expect.objectContaining({ name: 'conditionGap', step: { state: 'gap', candidates: [{ suite: 'e2e', file: browserCase.file }], moreCandidates: 1 } }),
      expect.objectContaining({ name: 'needsReplay', step: { state: 'unknown' } }),
    ]));

    const { out: limited } = await grow(root, '--entered-by', ask, '--limit', '1');
    expect(limited).toContain('and 1 more break; --limit widens break detail.');
    const { out: text } = await grow(root, '--entered-by', ask, '--limit', '10');
    expect(text).toContain('Recorded steps by current asked breaks — 3 held, 3 with a gap, 21 unknown.');
    expect(text).toContain('A call or its order needs its own break to be judged.');
    expect(text).toContain(`e2e · ${browserCase.file}`);
    expect(text).toContain(`unit · ${unitCase.file}`);
    expect(text).toContain(`variance proves --file ${browserCase.file} --name 'pays and refunds' --source ${file} --function needsReplay -- <command>`);
    expect(text).not.toMatch(/guaranteed|call order (?:is )?proved/iu);
    await expect(access(join(root, marker))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('keeps an asked break without a judgment visible and leaves a partly proven step unknown', async () => {
    const { root, browserCase } = await judgedJourney('unjudged');
    const ask = `${browserCase.file}:${browserCase.name}`;
    const { out } = await grow(root, '--entered-by', ask, '--format', 'json', '--limit', '10');
    const answer = JSON.parse(out);
    expect(answer.steps).toEqual({ held: 2, gap: 3, unknown: 22 });
    expect(answer.functions.find((one: { name: string }) => one.name === 'browserHeld')).toMatchObject({
      step: { state: 'unknown' },
      breaks: expect.arrayContaining([expect.objectContaining({ operator: 'callRemoved', state: 'unknown', layers: [
        expect.objectContaining({ missing: [expect.objectContaining({ file: browserCase.file, replay: { scope: 'case', name: browserCase.name } })] }),
      ] })]),
    });
  });

  it('keeps legacy per-break proofs visible without using them to establish a held step', async () => {
    const { root, browserCase } = await judgedJourney('legacy');
    const { out } = await grow(root, '--entered-by', `${browserCase.file}:${browserCase.name}`, '--format', 'json', '--limit', '10');
    const answer = JSON.parse(out);
    expect(answer.steps).toEqual({ held: 0, gap: 3, unknown: 24 });
    expect(answer.functions.find((one: { name: string }) => one.name === 'browserHeld')).toMatchObject({
      step: { state: 'unknown' },
      strength: { breaks: 1, survived: 0 },
      breaks: expect.arrayContaining([expect.objectContaining({ operator: 'bumped', layers: [
        expect.objectContaining({ proven: [expect.objectContaining({ file: browserCase.file })] }),
      ] })]),
    });
  });

  it('reads a whole-region stop as reach alongside a fine proof and still reports a whole-region survivor as a gap', async () => {
    const { root, browserCase } = await judgedJourney('coarse');
    const { out } = await grow(root, '--entered-by', `${browserCase.file}:${browserCase.name}`, '--format', 'json', '--limit', '10');
    const answer = JSON.parse(out);
    expect(answer.steps).toEqual({ held: 2, gap: 4, unknown: 21 });
    expect(answer.functions).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'browserHeld', step: { state: 'held' } }),
      expect.objectContaining({ name: 'unitHeld', step: expect.objectContaining({ state: 'gap' }) }),
    ]));
  });

  it.each(['no baseline', 'no source read'] as const)('leaves a separately proven step unknown when another ask has %s', async (inventory) => {
    const { root, browserCase } = await judgedJourney(inventory);
    const { out } = await grow(root, '--entered-by', `${browserCase.file}:${browserCase.name}`, '--format', 'json', '--limit', '10');
    const answer = JSON.parse(out);
    expect(answer.steps).toEqual({ held: 2, gap: 3, unknown: 22 });
    expect(answer.functions.find((one: { name: string }) => one.name === 'browserHeld')).toMatchObject({
      step: { state: 'unknown' },
      strength: { breaks: 1, survived: 0 },
      breaks: expect.arrayContaining([expect.objectContaining({ operator: 'callRemoved', state: 'unknown' })]),
    });
    const folder = await grow(root, '--file', 'packages/a', '--format', 'json', '--limit', '10');
    expect(JSON.parse(folder.out).functions.find((one: { name: string }) => one.name === 'browserHeld').breaks)
      .toEqual([expect.objectContaining({ operator: 'bumped' })]);
  });

  it('leaves a step unknown when a whole-region stop and survival conflict despite a fine proof', async () => {
    const { root, browserCase } = await judgedJourney('coarse conflict');
    const { out } = await grow(root, '--entered-by', `${browserCase.file}:${browserCase.name}`, '--format', 'json', '--limit', '12');
    const answer = JSON.parse(out);
    expect(answer.steps).toEqual({ held: 1, gap: 4, unknown: 22 });
    expect(answer.functions.find((one: { name: string }) => one.name === 'browserHeld')).toMatchObject({
      step: { state: 'unknown' },
      breaks: expect.arrayContaining([expect.objectContaining({ operator: 'returnsNothing', state: 'unknown', layers: [
        expect.objectContaining({ noticingFiles: 1, missing: [expect.objectContaining({ conflicting: true })] }),
      ] })]),
    });
  });

  it('leaves every entered step unknown with empty kept evidence and keeps file and folder answers as they were', async () => {
    const root = await checkout({ suites: { unit: INDEX, e2e: JOURNEY } });
    const { out } = await grow(root, '--entered-by', 'e2e/pay.spec.ts', '--format', 'json');
    expect(JSON.parse(out)).toMatchObject({ steps: { held: 0, gap: 0, unknown: 2 } });
    for (const file of ['packages/a', 'packages/a/src/pay.ts']) {
      const { out } = await grow(root, '--file', file, '--format', 'json');
      const answer = JSON.parse(out);
      expect(answer).not.toHaveProperty('steps');
      expect(answer.functions ?? []).not.toEqual(expect.arrayContaining([expect.objectContaining({ step: expect.anything() })]));
    }
  });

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
