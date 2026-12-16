// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { appendFile, copyFile, mkdtemp, readFile, realpath, rm, symlink } from 'node:fs/promises';
import { digestString } from '@variance-authority/core/format';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXTREME, cacheRootFor, readScope, scopeAnswer, testCoverageFile, type GrowAreaOf } from '@variance-authority/sense/test-selection';
import { growPolicy } from '../config-grow.js';
import { quoted } from '../direct-call.js';
import { formatScope } from './grow-scope-text.js';
import { keepVerdicts, keptBreakKey } from '../../../sense/src/janus/kept.js'; // sense publishes no writer of kept verdicts
import { sourceCut } from '../../../sense/src/test-selection/coverage-rows.js';
import { regionKey } from '../../../sense/src/test-selection/region-key.js';
import { INDEX, PAY, block, growFixture } from './grow.fixture.js';

const { checkout, grow } = growFixture();

/** A branch and its kept identity as the source cut spells them. */
function keptBranch(file: string, source: string, line: number) {
  const mode = 'presence' as const;
  const cut = sourceCut(source, file, mode)!;
  const row = cut.rows.find((row) => row.kind === 'branch' && row.startLine === line)!;
  const identity = { key: regionKey(row), digest: row.digest };
  return {
    path: row.path,
    read: { module: file, digests: [digestString(source)], mode, regions: [identity] },
    key: (operator: string) => keptBreakKey(file, identity, source, cut.blocks[row.ordinal]!, operator),
  };
}

/** Each listed function as `file:line name`, in the order `grow` lists them. */
async function listed(root: string, ...argv: string[]): Promise<readonly string[]> {
  const { code, out, err } = await grow(root, ...argv, '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return (JSON.parse(out) as { functions: { file: string; startLine: number; name: string }[] }).functions.map((one) => `${one.file}:${one.startLine} ${one.name}`);
}

describe('variance grow over a folder, a package or the project', () => {
  /** Package a's functions, longest first: `fee` is six lines, the callback `split` hands `map` one, every other three, and a tie goes by file, then line. */
  const A = ['packages/a/src/pay.ts:5 fee', 'packages/a/src/pay.ts:1 pay', 'packages/a/src/pay.ts:12 refund', 'packages/a/src/rate.ts:1 rate', 'packages/a/src/split.ts:1 split', 'packages/a/src/split.ts:2 split/map.arg0'];

  it('lists the functions of a folder, a package and the project, longest first', async () => {
    const root = await checkout();
    expect(await listed(root, '--file', 'packages/a/src')).toEqual(A);
    expect(await listed(root, '--file', 'packages/a')).toEqual(A);
    expect(await listed(root, '--file', '.')).toEqual([...A.slice(0, 5), 'packages/b/src/other.ts:1 other', A[5]]);
  });

  const scopeAsk = { scopes: ['packages/a'], rows: 20, limit: 10, storied: [], judged: [] };

  it('reports the same provisional grades when the scope API has no role evidence', async () => {
    const root = await checkout();
    const ask = { ...scopeAsk, records: [testCoverageFile(root, { suite: 'unit' })] };
    const unavailable = await readScope({
      ...ask,
      policy: { index: join(root, 'missing-index.bin'), fixed: [], historyComplete: false, slices: [], support: [] },
    });
    const standalone = await readScope(ask);
    if ('unread' in unavailable) throw new Error(unavailable.unread);
    if ('unread' in standalone) throw new Error(standalone.unread);
    expect(unavailable.grades).toMatchObject({ rolesRead: false, fixHistoryComplete: false });
    for (const result of [unavailable, standalone]) {
      expect(result.rows).toHaveLength(6);
      expect(result.rows.filter((row) => row.provisional)).toHaveLength(6);
      expect(result.grades).toMatchObject({ median: 'C', provisional: true });
    }
    expect(standalone.grades).toMatchObject({
      counts: unavailable.grades.counts,
      scopes: unavailable.grades.scopes,
    });
    expect(standalone).not.toHaveProperty('grades.rolesRead');
    expect(standalone).not.toHaveProperty('grades.fixHistoryComplete');
  });

  it('keeps provisional grades when the scope policy cannot read Git history', async () => {
    const checkoutRoot = await checkout();
    const root = await mkdtemp(join(tmpdir(), 'variance-grow-without-git-'));
    try {
      const record = join(root, 'coverage.bin');
      await copyFile(testCoverageFile(checkoutRoot, { suite: 'unit' }), record);
      const result = await readScope({ ...scopeAsk, records: [record], policy: growPolicy(root) });
      expect(result).toMatchObject({
        total: 6, grades: { median: 'C', rolesRead: false, fixHistoryComplete: false, provisional: true },
      });
      expect(result).toHaveProperty('grades.scopes.0.path', 'packages/a');
      expect(result).not.toHaveProperty('grades.scopes.0.colour');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('says each function on one line with its counts, a page of them whatever `--limit`, which cuts names alone', async () => {
    const root = await checkout();
    const { code, out } = await grow(root, '--file', 'packages/a', '--limit', '2');
    expect(code).toBe(0);
    expect(out).toContain([
      'Functions under packages/a, longest first: 6 of 6.',
      '  packages/a/src/pay.ts:5-10 fee, 6 lines: C (provisional), next: breaks a kept `proves` verdict caught; 0 own cases, 1 case of other packages; no story; no verdict',
      '  packages/a/src/pay.ts:1-3 pay, 3 lines: D (provisional), next: a case that enters every region; not entered: 2; 1 own case; no story; no verdict',
      '  packages/a/src/pay.ts:12-14 refund, 3 lines: F (provisional), next: a case that enters it; 0 own cases; no story; no verdict',
    ].join('\n'));
    // The grade of the folder is the median of the modules, the lower middle one where two stand, with the functions at each grade.
    expect(out).toContain('Grade under packages/a: C (provisional), by the median of the level below. F 1, D 1, C 4, a file\'s own top-level code counting as one function.');
    expect(out).toContain('  package packages/a: C (provisional); F 1, D 1, C 4');
    expect(out).not.toContain('more function');
    // A scope's answer is its functions: no region is listed whole.
    expect(out).not.toContain('Unguarded:');
  });

  it('lists under `--target` only the scopes graded below it, worst first, and refuses a grade the ladder lacks or a file', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', '.', '--target', 'C');
    const scopes = out.split('\n').filter((line) => /^ {2}(module|folder|package|project) /u.test(line));
    expect(scopes.length).toBeGreaterThan(0);
    expect(scopes.every((line) => !/: C;/u.test(line))).toBe(true);
    expect((await grow(root, '--file', '.', '--target', 'Z')).err).toContain('`--target` takes a grade');
    expect((await grow(root, '--file', 'packages/a/src/pay.ts', '--target', 'C')).err).toContain('`--target` lists the scopes below a grade under a folder');
  });

  it('names what it has not read: the functions no story reached and the files no `proves` verdict judged, with the command for each', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', 'packages/a', '--limit', '2');
    expect(out).toContain([
      // Every function a case ran and no story reached is counted, `rate` and `split` among them though no parameter of theirs has a value to read.
      'Not read: 5 functions no story says what they were handed: run packages/a/src/pay.test.ts, packages/b/src/use.test.ts with VARIANCE_AUTHORITY_STORY=1 to record them.',
      '  1 function no case of the record ran, so no story can say.',
    ].join('\n'));
    expect(out).toContain([
      'Not read: 3 files no `proves` verdict judged:',
      `  (cd ${quoted(root)} && variance proves --file packages/a/src/pay.test.ts --source packages/a/src/pay.ts -- <command>)`,
      `  (cd ${quoted(root)} && variance proves --file packages/b/src/use.test.ts --source packages/a/src/rate.ts -- <command>)`,
      '  and 1 more file; --limit widens it.',
    ].join('\n'));
  });

  it('counts unlayered verdicts even when layer attribution needs a fresh ask', async () => {
    const target = await realpath(await checkout());
    const elsewhere = await checkout();
    const root = join(elsewhere, "operator's target");
    await symlink(target, root, 'dir');
    // A test that read `pay.ts` whole holds its verdicts while the file's text does; `fee` is keyed as `protectionOf` keys a break.
    const fee = ['function', 'fee', 'entry', '1'].join('\0');
    const pay = { module: 'packages/a/src/pay.ts', digests: [digestString(await readFile(join(root, 'packages/a/src/pay.ts'), 'utf8'))] };
    const key = (operator: string) => JSON.stringify(['packages/a/src/pay.ts', fee, 'd', 't', operator]);
    await keepVerdicts({ root, file: 'packages/b/src/use.test.ts', command: ['node'], cwd: root, policy: EXTREME }, {
      deadline: 1000,
      tests: new Map([['uses fee', { reads: { preconditions: [], modules: [pay] }, cases: 1 }]]),
      verdicts: [{ key: key('empty'), test: 'uses fee', verdict: 'noticed' }, { key: key('return'), test: 'uses fee', verdict: 'survived' }],
    });
    // The file's checkouts share one cache: the verdicts kept here are removed before the next test asks.
    const { out } = await grow(root, '--file', 'packages/a', '--limit', '2').finally(() => rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true }));
    expect(out).toContain('  packages/a/src/pay.ts:5-10 fee, 6 lines: C (provisional), next: breaks a kept `proves` verdict caught; 0 own cases, 1 case of other packages; no story; 1 of 2 breaks survived');
    expect(out).toContain('Not read: 2 files no `proves` verdict judged:');
    expect(out).toContain('unit: exposure unknown, 1 reaching file');
    expect(out).toContain('--source packages/a/src/pay.ts --function fee -- <command>');
    expect(out.slice(out.indexOf('Not read: 2 files no'))).not.toContain('--source packages/a/src/pay.ts');
    const prefix = `(cd '${elsewhere}/operator'\\''s target' && variance proves`;
    const commands = out.split('\n').map((line) => line.trim());
    expect(commands).toEqual(expect.arrayContaining([
      `${prefix} --file packages/a/src/pay.test.ts --source packages/a/src/split.ts -- <command>)`,
      `${prefix} --file packages/b/src/use.test.ts --name 'uses fee' --source packages/a/src/pay.ts --function fee -- <command>)`,
    ]));
  });

  it('does not offer a replay that would choose another case with the same name', async () => {
    const file = 'packages/a/src/pay.ts';
    const known = INDEX.tests[0];
    const tests = [{ ...known, id: 'a', name: 'adds' }, { ...known, id: 'b', name: 'adds' }, known];
    const unit = { tests, modules: [{ file, blocks: [block('fee', 5, 10, [1, 2])] }] };
    const root = await checkout({ suites: { unit } });
    const identity = { id: known.id, suite: 'unit' };
    const read = { module: file, digests: [digestString(PAY)] };
    try {
      await keepVerdicts({ root, file: known.file, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[known.name, identity]]) }, {
        deadline: 1000,
        tests: new Map([[known.name, { reads: { preconditions: [], modules: [read], case: identity }, cases: 1 }]]),
        verdicts: [{ key: JSON.stringify([file, ['function', 'fee', 'entry', '1'].join('\0'), 'd', 't', 'empty']), test: known.name, verdict: 'survived' }],
      });
      const { code, out } = await grow(root, '--file', 'packages/a', '--format', 'json');
      expect(code).toBe(0);
      const [broken] = JSON.parse(out).functions.find((one: { name: string }) => one.name === 'fee').breaks;
      expect(broken).toMatchObject({ state: 'unknown', layers: [{ missing: [{ file: known.file, name: 'adds', id: 'b', suite: 'unit', duplicateName: true }] }] });
      expect(broken.layers[0].missing[0].replay).toBeUndefined();
      const { out: text } = await grow(root, '--file', 'packages/a');
      expect(text).toContain(`unit · ${known.file}: adds`);
      expect(text).toContain('More than one case in this file has that name.');
      expect(text).not.toContain(`variance proves --file ${known.file} --name adds`);
      expect(text).not.toContain('If this case is recorded by more than one suite');
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it.each([
    { title: 'held when another layer proves it', unit: 'survived', integration: 'proven', state: 'held', exposure: 1 },
    { title: 'redundant when two kinds prove it', unit: 'proven', integration: 'proven', state: 'redundant', exposure: 1 },
    { title: 'a gap when only code notices', unit: 'survived', integration: 'noticed', state: 'gap', exposure: 1 },
    { title: 'unknown when a candidate was never asked', unit: 'proven', state: 'unknown' },
    { title: 'unknown when a replay misses the break', unit: 'proven', integration: 'notReached', state: 'unknown' },
    { title: 'unknown when the proof test changed', unit: 'survived', integration: 'proven', stale: true, state: 'unknown' },
    { title: 'unknown when current asks disagree', unit: 'survived', integration: 'proven', conflict: true, state: 'unknown', exposure: 1 },
    { title: 'unknown when a third suite was not recorded', unit: 'proven', integration: 'survived', unread: true, state: 'unknown', exposure: 0 },
    { title: 'unknown when another suite records the same case', unit: 'proven', shared: true, state: 'unknown' },
  ] as const)('reports a layered break as $title', async (scenario) => {
    const file = 'packages/a/src/pay.ts';
    const unitCase = INDEX.tests[0];
    const integrationCase = 'shared' in scenario ? unitCase : INDEX.tests[1];
    const second = { ...integrationCase, id: 'another', name: 'another use of fee' };
    const unit = { ...INDEX, tests: [unitCase], modules: [{ file, blocks: [block('fee', 5, 10, [0])] }] };
    const integration = { ...INDEX, tests: [integrationCase, second], modules: [{ file, blocks: [block('fee', 5, 10, [0, 1])] }] };
    const root = await checkout({ suites: { unit, integration, ...('unread' in scenario ? { e2e: null } : {}) } });
    const read = { module: file, digests: [digestString(await readFile(join(root, file), 'utf8'))] };
    const key = JSON.stringify([file, ['function', 'fee', 'entry', '1'].join('\0'), 'd', 't', 'swapped', 0, 1, '>']);
    async function keep(suite: string, testFile: string, cases: readonly { readonly name: string; readonly id: string }[], verdict: 'proven' | 'survived' | 'noticed' | 'notReached', command: readonly string[] = ['node']) {
      const digest = digestString(await readFile(join(root, testFile), 'utf8'));
      const identities = new Map(cases.map(({ name, id }) => [name, { suite, id }]));
      await keepVerdicts({ root, file: testFile, command, cwd: root, policy: EXTREME, cases: identities }, {
        deadline: 1000,
        tests: new Map([...identities].map(([name, seen]) => [name, { reads: { preconditions: [{ name: testFile, digest }], modules: [read], case: seen }, cases: 1 }])),
        verdicts: cases.map(({ name }) => ({ key, test: name, verdict })),
      });
    }
    try {
      await keep('unit', unitCase.file, [unitCase], scenario.unit);
      if ('integration' in scenario) await keep('integration', integrationCase.file, [integrationCase, second], scenario.integration);
      if ('conflict' in scenario) await keep('integration', integrationCase.file, [integrationCase, second], 'survived', ['node', 'second-runner.js']);
      if ('stale' in scenario) await appendFile(join(root, integrationCase.file), '\n// refreshed fixture test\n');
      const { code, out } = await grow(root, '--file', 'packages/a', '--format', 'json');
      expect(code).toBe(0);
      const [broken] = JSON.parse(out).functions.find((one: { name: string }) => one.name === 'fee').breaks;
      expect(broken.state).toBe(scenario.state);
      expect(broken.layers).toEqual([
        expect.objectContaining({ kind: 'unit', reachingFiles: 1, noticingFiles: scenario.unit === 'proven' ? 1 : 0 }),
        expect.objectContaining({ kind: 'integration', reachingFiles: 1 }),
      ]);
      const integrationLayer = broken.layers[1];
      expect(integrationLayer.noticingFiles).toBe('exposure' in scenario ? scenario.exposure : undefined);
      if (scenario.state === 'held' || scenario.state === 'redundant') {
        expect(integrationLayer.proven).toHaveLength(2);
        expect(integrationLayer.proven).toEqual(expect.arrayContaining([
          expect.objectContaining({ file: integrationCase.file, name: integrationCase.name }),
          expect.objectContaining({ file: integrationCase.file, name: second.name }),
        ]));
      }
      if (scenario.title === 'held when another layer proves it' || scenario.title === 'unknown when a candidate was never asked') {
        const { out: text } = await grow(root, '--file', 'packages/a', '--limit', '1');
        expect(text).toContain('and 1 more case; --limit widens it.');
        expect(text).not.toContain(integrationCase.name);
      }
      if (!('exposure' in scenario) || 'conflict' in scenario) {
        const cases = [integrationCase, second].map(({ file: test, name, id }) => ({
          file: test, name, id, suite: 'integration', replay: { scope: 'case', name }, ...('conflict' in scenario ? { conflicting: true } : {}),
        }));
        expect(integrationLayer.missing).toHaveLength(2);
        expect(integrationLayer.missing).toEqual(expect.arrayContaining(cases));
      }
      if ('conflict' in scenario) expect(integrationLayer).toMatchObject({ complete: false, proven: [] });
      if ('shared' in scenario) {
        const { out: text } = await grow(root, '--file', 'packages/a');
        expect(text).toContain('If this case is recorded by more than one suite, use a checkout whose record holds one suite for it.');
        expect(text).toContain(`integration · ${integrationCase.file}: ${integrationCase.name}`);
        expect(text).toContain(`variance proves --file ${integrationCase.file} --name ${integrationCase.name} --source ${file} --function fee -- <command>`);
      }
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it.each([
    { title: 'failed replay', verdict: 'failed', reachingFiles: 2, noticingFiles: 1, state: 'unknown' },
    { title: 'survived replay', verdict: 'survived', reachingFiles: 2, noticingFiles: 0, state: 'gap' },
    { title: 'notReached replay', verdict: 'notReached', reachingFiles: 1, noticingFiles: 0, state: 'gap' },
    { title: 'unasked replay', verdict: 'unasked', reachingFiles: 1, noticingFiles: 0, state: 'unknown' },
    { title: 'unasked replay with no owner evidence', verdict: 'unasked', legacy: true, reachingFiles: 1, noticingFiles: 0, state: 'unknown' },
  ] as const)('reports enclosing and direct candidates for a forced branch with a $title', async (scenario) => {
    const { verdict, reachingFiles, noticingFiles, state } = scenario;
    const file = 'packages/a/src/pay.ts';
    const [skipped, took] = INDEX.tests;
    const passedBy = verdict === 'unasked' ? { ...skipped, file: took.file } : skipped;
    const branch = keptBranch(file, PAY, 6);
    const unit = { tests: [passedBy, took], modules: [{ file, blocks: [block('fee', 5, 10, [0, 1]), block('fee', 6, 8, [1], 'branch', branch.path)] }] };
    const root = await checkout({ suites: { unit } });
    const read = 'legacy' in scenario ? { module: file, digests: branch.read.digests } : branch.read;
    async function keep(test: typeof took | typeof passedBy, operator: string, outcome: 'failed' | 'survived' | 'notReached' = 'failed') {
      const recorded = { id: test.id, suite: 'unit' };
      await keepVerdicts({ root, file: test.file, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[test.name, recorded]]) }, {
        deadline: 1000,
        tests: new Map([[test.name, { reads: { preconditions: [], modules: [read], case: recorded }, cases: 1 }]]),
        verdicts: [{ key: branch.key(operator), test: test.name, verdict: outcome }],
      });
    }
    try {
      await keep(took, 'skipped');
      if (verdict !== 'unasked') await keep(passedBy, 'alwaysTaken', verdict);
      if (verdict !== 'failed') await keep(took, 'alwaysTaken', 'survived');
      const { code, out } = await grow(root, '--file', 'packages/a', '--suite', 'unit', '--format', 'json');
      expect(code).toBe(0);
      const breaks = JSON.parse(out).functions.find((one: { name: string }) => one.name === 'fee').breaks;
      expect(breaks).toHaveLength(2);
      expect(breaks).toEqual(expect.arrayContaining([
        expect.objectContaining({ operator: 'skipped', state: 'gap', lines: [6, 8], region: 'branch', layers: [expect.objectContaining({ kind: 'unit', reachingFiles: 1, noticingFiles: 1, proven: [] })] }),
        expect.objectContaining({ operator: 'alwaysTaken', state, lines: [6, 8], region: 'branch', layers: [expect.objectContaining({ kind: 'unit', reachingFiles, noticingFiles, proven: [] })] }),
      ]));
      if (verdict === 'unasked') {
        const forced = breaks.find((one: { operator: string }) => one.operator === 'alwaysTaken');
        expect(forced.layers[0]).toMatchObject({
          complete: false,
          missing: 'legacy' in scenario ? [] : [{
            file: passedBy.file, name: passedBy.name, id: passedBy.id, suite: 'unit', conditionUnknown: true, conditionReplay: true, replay: { scope: 'file' },
          }],
        });
        const { out: text } = await grow(root, '--file', 'packages/a', '--suite', 'unit');
        const ask = `variance proves --file ${passedBy.file} --source ${file} --function fee -- <command>`;
        if ('legacy' in scenario) expect(text).not.toContain(ask);
        else expect(text).toContain(ask);
        expect(text).not.toContain(`--name ${passedBy.name} --source ${file} --function fee`);
      }
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it.each([
    { title: 'uses the owner of a nested condition and offers whole-file replay only where a case entered the branch', placement: 'exact' },
    { title: 'keeps a forced condition unknown when its recorded owner is ambiguous', placement: 'ambiguousOwner' },
    { title: 'leaves a kept break without a recorded region unplaced', placement: 'missingRegion' },
    { title: 'leaves a kept branch unplaced when the shown function does not enclose it', placement: 'missingFunction' },
  ] as const)('$title', async ({ placement }) => {
    const file = 'packages/a/src/pay.ts';
    const source = [
      'export function fee(amount: number): number {',
      '  if (amount > 10) {',
      '    if (amount < 20) {',
      '      return 1;',
      '    }',
      '  }',
      '  return 0;',
      '}',
      '',
    ].join('\n');
    const outside = { file: 'packages/a/src/outside.test.ts', id: 'outside', name: 'skips outer branch' };
    const took = INDEX.tests[1];
    const sameFile = { file: took.file, id: 'same file', name: 'skips inner branch' };
    const otherFile = { file: 'packages/a/src/other.test.ts', id: 'other file', name: 'also skips inner branch' };
    const inner = keptBranch(file, source, 3);
    const outer = keptBranch(file, source, 2);
    const unit = { tests: [outside, took, sameFile, otherFile], modules: [{ file, blocks: [
      block('fee', 1, placement === 'missingFunction' ? 2 : 8, [0, 1, 2, 3]),
      block('fee', 2, 6, [1, 2, 3], 'branch', outer.path),
      ...(placement === 'ambiguousOwner' ? [block('fee', 6, 6, [0], 'branch', outer.path)] : []),
      ...(placement === 'missingRegion' ? [] : [block('fee', 3, 5, [1], 'branch', inner.path)]),
    ] }] };
    const root = await checkout({ suites: { unit: null }, later: { pay: source, suites: { unit } } });
    const recorded = { id: took.id, suite: 'unit' };
    try {
      await keepVerdicts({ root, file: took.file, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[took.name, recorded]]) }, {
        deadline: 1000,
        tests: new Map([[took.name, { reads: { preconditions: [], modules: [inner.read], case: recorded }, cases: 1 }]]),
        verdicts: [{ key: inner.key('alwaysTaken'), test: took.name, verdict: 'survived' }],
      });
      const { code, out } = await grow(root, '--file', 'packages/a', '--suite', 'unit', '--format', 'json');
      expect(code).toBe(0);
      const fee = JSON.parse(out).functions.find((one: { name: string }) => one.name === 'fee');
      if (placement === 'missingRegion' || placement === 'missingFunction') {
        expect(fee.breaks).toBeUndefined();
        return;
      }
      const [forced] = fee.breaks;
      if (placement === 'ambiguousOwner') {
        expect(forced).toMatchObject({ state: 'unknown', layers: [{ complete: false, reachingFiles: 1, missing: [] }] });
        const { out: text } = await grow(root, '--file', 'packages/a', '--suite', 'unit');
        expect(text).not.toContain('--function fee -- <command>');
        return;
      }
      expect(forced).toMatchObject({ state: 'unknown', layers: [{ missing: [
        { ...otherFile, suite: 'unit', conditionUnknown: true },
        { ...sameFile, suite: 'unit', conditionUnknown: true, conditionReplay: true, replay: { scope: 'file' } },
      ] }] });
      expect(forced.layers[0].missing[0].replay).toBeUndefined();
      const { out: text } = await grow(root, '--file', 'packages/a', '--suite', 'unit');
      expect(text).toContain(`variance proves --file ${sameFile.file} --source ${file} --function fee -- <command>`);
      expect(text).not.toContain(`variance proves --file ${otherFile.file} --source ${file} --function fee -- <command>`);
      expect(text).not.toContain(outside.name);
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it.each([
    { title: 'shows a current kept break when another suite recorded the function before it moved', currentFirst: true },
    { title: 'leaves the layers unknown when the older cut frames the moved function', currentFirst: false },
  ])('$title', async ({ currentFirst }) => {
    const file = 'packages/a/src/pay.ts';
    const [pay, ...after] = PAY.split('\n\n');
    const source = `${after.join('\n\n').trimEnd()}\n\n${pay}\n`;
    const cut = sourceCut(source, file, 'presence')!;
    const row = cut.rows.find((row) => row.kind === 'function' && row.name === 'pay')!;
    const region = { key: regionKey(row), digest: row.digest };
    const [current, old] = INDEX.tests;
    const afterMove = { tests: [current], modules: [{ file, blocks: [block('pay', row.startLine!, row.endLine!, [0])] }] };
    const beforeMove = { tests: [old], modules: [{ file, blocks: [block('pay', 1, 3, [0])] }] };
    const suite = currentFirst ? 'unit' : 'integration';
    const root = await checkout({
      suites: { unit: currentFirst ? null : beforeMove, integration: currentFirst ? beforeMove : null },
      later: { pay: source, suites: { [suite]: afterMove } },
    });
    const identity = { id: current.id, suite };
    try {
      await keepVerdicts({ root, file: current.file, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[current.name, identity]]) }, {
        deadline: 1000,
        tests: new Map([[current.name, { reads: { preconditions: [], modules: [{ module: file, digests: [cut.sourceDigest], mode: 'presence', regions: [region] }], case: identity }, cases: 1 }]]),
        verdicts: [{ key: keptBreakKey(file, region, source, cut.blocks[row.ordinal]!, 'empty'), test: current.name, verdict: 'survived' }],
      });
      const { code, out } = await grow(root, '--file', 'packages/a', '--format', 'json');
      expect(code).toBe(0);
      const currentPay = JSON.parse(out).functions.find((one: { name: string }) => one.name === 'pay');
      const [startLine, endLine] = currentFirst ? [row.startLine, row.endLine] : [1, 3];
      expect(currentPay).toMatchObject({ startLine, endLine, strength: { breaks: 1, survived: 1 }, breaks: [{
        operator: 'empty', state: 'unknown', differentCuts: true, lines: [startLine, endLine], layers: [],
      }] });
      const { out: text } = await grow(root, '--file', 'packages/a');
      expect(text).toContain('The recordings place this region in different versions of the file.');
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it('shares the break detail limit across functions and counts omitted breaks', async () => {
    const file = 'packages/a/src/pay.ts';
    const root = await checkout();
    const read = { module: file, digests: [digestString(await readFile(join(root, file), 'utf8'))] };
    try {
      for (const [name, test] of [['fee', INDEX.tests[1]], ['pay', INDEX.tests[0]]] as const) {
        const identity = { id: test.id, suite: 'unit' };
        const key = [file, ['function', name, 'entry', '1'].join('\0'), 'd', 't', 'swapped', 0, 1, '>'];
        await keepVerdicts({ root, file: test.file, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[test.name, identity]]) }, {
          deadline: 1000,
          tests: new Map([[test.name, { reads: { preconditions: [], modules: [read], case: identity }, cases: 1 }]]),
          verdicts: [{ key: JSON.stringify(key), test: test.name, verdict: 'survived' }],
        });
      }
      const { out } = await grow(root, '--file', 'packages/a', '--format', 'json', '--limit', '1');
      expect(JSON.parse(out).functions).toEqual(expect.arrayContaining([
        expect.objectContaining({ name: 'fee', breaks: [expect.objectContaining({ state: 'gap' })] }),
        expect.objectContaining({ name: 'pay', breaks: [], moreBreaks: 1 }),
      ]));
      const { out: text } = await grow(root, '--file', 'packages/a', '--limit', '1');
      expect(text).toContain('and 1 more break; --limit widens break detail.');
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it('counts a file a case ran only the top-level code of among the files no `proves` verdict judged', async () => {
    const table = { file: 'packages/a/src/table.ts', blocks: [block('', 1, 1, [0], 'module', 'module')] };
    const root = await checkout({ suites: { unit: { ...INDEX, modules: [...INDEX.modules, table] } } });
    const { out } = await grow(root, '--file', 'packages/a', '--limit', '2');
    expect(out).toContain('Not read: 4 files no `proves` verdict judged:');
    expect(out).toContain('  and 2 more files; --limit widens it.');
  });

  it('says the cases it counted of a function whose reach the records cannot settle, and that it read none of one the area did not hold', () => {
    const row = (name: string, startLine: number) => ({ file: 'src/a.ts', name, path: 'entry', startLine, endLine: startLine + 2, ...(name === 'lost' ? { grade: 'E', next: 'half' as const, missing: [{ startLine: 6, endLine: 6 }, { startLine: 7, endLine: 8 }] } : { grade: 'C', next: 'breaks' as const, missing: [] }) });
    const counts = { total: 2, empty: [], unstoried: 0, record: [], recordFiles: 0, unrun: 0, unjudged: 0, judge: [], unrunFiles: 0, stopped: [], stoppedCases: 0, grades: { median: 'C', counts: [], scopes: [], below: 0 } };
    const region = { file: 'src/a.ts', name: 'held', region: 'function', startLine: 1, endLine: 3, kind: 'unknown', own: 0, foreign: { files: 7, cases: 103 } };
    const now = { regions: new Map([['r', region]]), rows: new Map() } as unknown as Pick<GrowAreaOf, 'regions' | 'rows'>;
    const scope = scopeAnswer({ ...counts, rows: [row('held', 1), row('lost', 5)] }, now, [], new Map(), () => false);
    const text = formatScope({ root: process.cwd(), read: ['unit'], refused: [], scope: { ...scope, under: ['src'] } }, 'text');
    expect(text).toContain('src/a.ts:1-3 held, 3 lines: C, next: breaks a kept `proves` verdict caught; 0 own cases, 103 cases of other packages, reach unknown;');
    expect(text).toContain('src/a.ts:5-7 lost, 3 lines: E, next: a case that enters half of it; not entered: 6, 7-8; reach not read;');
    expect(scope.functions[1]!.reach).toBeUndefined();
  });

  it('refuses a folder that holds no recorded source as a folder, not as a file the run never loaded', async () => {
    const root = await checkout({ later: { pay: PAY, add: { 'docs/guide.md': '# guide\n' }, suites: { unit: INDEX } } });
    const { code, err } = await grow(root, '--file', 'docs');
    expect(code).toBe(2);
    expect(err).toContain('`docs` is a folder that holds no recorded source file: no run of unit loaded a file under it.');
    expect(err).not.toContain('never loaded');
  });

  it('refuses a folder beside a change, or beside a file, whose functions it would list under the folder', async () => {
    const root = await checkout();
    for (const argv of [['--since', 'HEAD'], ['--function', 'fee'], ['--file', 'packages/b/src/other.ts']]) {
      const { code, err } = await grow(root, '--file', 'packages/a', ...argv);
      expect([code, err.split('\n')[0]!.startsWith('`packages/a` is a folder')]).toEqual([2, true]);
    }
  });

  it('answers a file as it did, with no function list', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', 'packages/a/src/pay.ts');
    expect(out).not.toContain('Functions under');
    expect(out).toContain('regions ');
  });
});
