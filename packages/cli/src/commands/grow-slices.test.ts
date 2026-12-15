// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { EXTREME, cacheRootFor } from '@variance-authority/sense/test-selection';
import { prepareCodeMap, updateSourceIndex } from '@variance-authority/sense';
import { describe, expect, it } from 'vitest';
import { keepVerdicts, keptBreakKey } from '../../../sense/src/janus/kept.js'; // sense publishes no writer of kept verdicts
import { fineSites } from '../../../sense/src/janus/fine-break.js';
import { sourceCut } from '../../../sense/src/test-selection/coverage-rows.js';
import { regionKey } from '../../../sense/src/test-selection/region-key.js';
import { block, growFixture } from './grow.fixture.js';

const { checkout, grow } = growFixture();
const FULL_SCOPES = ['--limit', '20'] as const;
const ROOT = 'packages/a/src';
const TEST = ROOT + '/pay.test.ts';
const paths = (name: string): string => ROOT + '/' + name + '.ts';
const CASE = { id: 'one', file: TEST, name: 'charges' };

const sources = {
  'aa-standard': 'standard',
  'flexible': 'flexible',
  'loose': 'loose',
  'old': 'old',
  'opted-helper': 'optedHelper',
  'plain-helper': 'plainHelper',
  'unrun.test': 'unusedTest',
  'zz-critical': 'critical',
};

async function repository(publishRoles = true, shallow = false, missingRole = false) {
  const modules = Object.entries(sources).map(([name, fn]) => ({ file: paths(name), blocks: [block(fn, 1, 1, [0])] }));
  if (missingRole) modules.push({ file: 'packages/b/src/other.ts', blocks: [block('other', 1, 3, [0])] });
  const cases = { tests: [CASE], modules };
  const root = await checkout({
    suites: {
      unit: cases,
      ...(publishRoles ? {} : { integration: {
        tests: [{ id: 'foreign', file: 'packages/b/src/use.test.ts', name: 'imports a test helper' }],
        modules: [{ file: TEST, blocks: [block('fixtureTest', 1, 1, [0])] }],
      } }),
    },
    grow: { slices: [{ glob: paths('flexible'), colour: 'flexible' }], support: [ROOT + '/opted-*.ts'] },
    payTest: "import './plain-helper.js';\nimport './opted-helper.js';\n",
  });
  const put = (file: string, value: string) => writeFile(join(root, file), value);
  await put('packages/a/package.json', JSON.stringify({ name: 'a', exports: './src/index.ts' }));
  await put(paths('index'), ['aa-standard', 'flexible', 'old', 'zz-critical'].map((name) => "export * from './" + name + ".js';").join('\n') + '\n');
  for (const [name, fn] of Object.entries(sources)) {
    if (missingRole && name === 'plain-helper') continue;
    await put(paths(name), 'export function ' + fn + '() { return 1; }\n');
  }
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', ...args], { cwd: root, encoding: 'utf8' });
  git('add', '.');
  git('commit', '-qm', 'fixture sources');
  await put(paths('old'), 'export function old() { return 2; }\n');
  const old = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  git('add', paths('old'));
  execFileSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'fix: expired', '--date', old], {
    cwd: root, env: { ...process.env, GIT_COMMITTER_DATE: old },
  });
  git('checkout', '-qb', 'correction');
  for (const name of ['zz-critical', 'flexible', 'loose'] as const) {
    await put(paths(name), 'export function ' + sources[name] + '() { return 2; }\n');
  }
  git('add', '.');
  git('commit', '-qm', 'fix(grow): current correction');
  git('checkout', '-q', 'main');
  git('merge', '--no-ff', '-qm', 'Merge fixture correction', 'correction');
  if (shallow) await put('.git/shallow', git('rev-parse', 'HEAD^1'));
  const scan = await updateSourceIndex(root);
  if (publishRoles) await prepareCodeMap(root, undefined, scan);
  if (missingRole) await put(paths('plain-helper'), 'export function plainHelper() { return 1; }\n');
  return root;
}

interface Grade {
  readonly path: string;
  readonly median: string;
  readonly colour?: string;
  readonly colourFrom?: string;
  readonly provisional?: true;
}

interface Answer {
  readonly total: number;
  readonly functions: readonly { readonly name: string; readonly grade?: string }[];
  readonly grades: { readonly scopes: readonly Grade[]; readonly provisional?: true };
}

async function answer(root: string, ...args: string[]): Promise<Answer> {
  const result = await grow(root, ...args, '--format', 'json');
  expect([result.code, result.err]).toEqual([0, '']);
  return JSON.parse(result.out) as Answer;
}

const scope = (value: Answer, name: string): Grade | undefined => value.grades.scopes.find(({ path }) => path === paths(name));

describe('variance grow scope policy', () => {
  it('orders a recent rooted fix before a standard module at the same grade, even under a limit', async () => {
    const root = await repository();
    const untargeted = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(untargeted, 'zz-critical')).toMatchObject({ median: 'C', colour: 'critical', colourFrom: 'derived' });
    expect(scope(untargeted, 'aa-standard')).toMatchObject({ median: 'C', colour: 'standard', colourFrom: 'derived' });
    expect(scope(untargeted, 'old')).toMatchObject({ colour: 'standard' });
    expect(scope(untargeted, 'loose')).toMatchObject({ colour: 'standard' });
    const packaged = await answer(root, '--file', 'packages/a', ...FULL_SCOPES);
    expect(packaged.grades.scopes).toContainEqual(expect.objectContaining({ path: 'packages/a', colour: 'critical' }));
    const first = await answer(root, '--file', ROOT, '--target', 'B', '--limit', '1');
    expect(first.grades.scopes).toEqual([expect.objectContaining({ path: paths('zz-critical'), colour: 'critical' })]);
    const text = await grow(root, '--file', ROOT, '--target', 'B', '--limit', '1');
    expect(text.out).toContain('module ' + paths('zz-critical') + ': C; C 1 (critical, derived)');
  });

  it('keeps the grade of a flexible override and removes it from the below-target list', async () => {
    const root = await repository();
    const untargeted = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(untargeted, 'flexible')).toMatchObject({ median: 'C', colour: 'flexible', colourFrom: 'declared' });
    const targeted = await answer(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
    expect(scope(targeted, 'flexible')).toBeUndefined();
  });

  it('shows a flexible function’s grade and kept strength without owing work', async () => {
    const root = await repository();
    const file = paths('flexible');
    const source = await readFile(join(root, file), 'utf8');
    const cut = sourceCut(source, file, 'presence')!;
    const row = cut.rows.find(({ kind }) => kind === 'function')!;
    const fn = cut.blocks[row.ordinal]!;
    const site = fineSites(file, source, fn, [fn]).find(({ operator }) => operator === 'bumped')!;
    const key = keptBreakKey(file, { key: regionKey(row), digest: row.digest }, source, fn, site.operator, site);
    const identity = { suite: 'unit', id: CASE.id };
    try {
      await keepVerdicts({ root, file: TEST, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[CASE.name, identity]]) }, {
        deadline: 1000,
        tests: new Map([[CASE.name, { reads: { preconditions: [], modules: [{ module: file, digests: [digestString(source)] }], case: identity }, cases: 1 }]]),
        verdicts: [{ key, test: CASE.name, verdict: 'survived' }],
      });
      const json = await answer(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
      const flexible = json.functions.find(({ name }) => name === 'flexible');
      expect(flexible).toMatchObject({ grade: 'C', reach: { own: 1 }, strength: { breaks: 1, survived: 1 } });
      expect(flexible).not.toHaveProperty('breaks');
      expect(flexible).not.toHaveProperty('next');
      expect(flexible).not.toHaveProperty('missing');
      const text = await grow(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
      expect(text.out).toContain(file + ':1-1 flexible, 1 line: C');
      expect(text.out).toContain('1 of 1 break survived');
      expect(text.out).not.toMatch(/flexible, 1 line:.*next:/u);
      expect(text.out).not.toContain('bumped');
      expect(text.out).not.toContain('--source ' + file);
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it('uses the last matching declaration even for a directory spelled with digits', async () => {
    const file = '123/store.ts';
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [{ file, blocks: [block('store', 1, 1, [0])] }] } },
      grow: { slices: [{ glob: '**', colour: 'flexible' }, { glob: '123', colour: 'standard' }] },
      edited: { [file]: 'export function store() { return 1; }\n' },
    });
    const listed = await answer(root, '--file', '123', '--target', 'B');
    expect(listed.grades.scopes).toContainEqual(expect.objectContaining({ path: file, colour: 'standard', colourFrom: 'declared' }));
  });

  it('grades only opted-in support and preserves those functions in the recorded journey', async () => {
    const root = await repository();
    const listed = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(listed, 'opted-helper')).toMatchObject({ median: 'C' });
    expect(scope(listed, 'plain-helper')).toBeUndefined();
    expect(scope(listed, 'unrun.test')).toBeUndefined();
    const journey = await answer(root, '--entered-by', TEST + ':charges');
    expect(journey.total).toBe(Object.keys(sources).length);
    expect(journey.functions.find(({ name }) => name === 'plainHelper')).toEqual(expect.objectContaining({ name: 'plainHelper' }));
    expect(journey.functions.find(({ name }) => name === 'plainHelper')).not.toHaveProperty('grade');
    expect(journey.functions.find(({ name }) => name === 'unusedTest')).not.toHaveProperty('grade');
  });

  it('uses a witnessed fix in shallow history and leaves an unwitnessed colour unknown', async () => {
    const root = await repository(true, true);
    const listed = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(listed, 'zz-critical')).toMatchObject({ colour: 'critical' });
    expect(scope(listed, 'aa-standard')).not.toHaveProperty('colour');
  });

  it('uses a declaration when role evidence is unavailable and leaves other colours unknown', async () => {
    const root = await repository(false);
    const listed = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(listed, 'flexible')).toMatchObject({ colour: 'flexible', colourFrom: 'declared' });
    expect(scope(listed, 'aa-standard')).not.toHaveProperty('colour');
    const targeted = await answer(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
    expect(scope(targeted, 'flexible')).toBeUndefined();
    expect(scope(targeted, 'aa-standard')).toMatchObject({ median: 'C', provisional: true });
    expect(targeted.grades.provisional).toBe(true);
    expect(targeted.functions.find(({ name }) => name === 'plainHelper')).toMatchObject({ grade: 'C', provisional: true });
    expect(targeted.functions.find(({ name }) => name === 'fixtureTest')).not.toHaveProperty('grade');
    const text = await grow(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
    expect(text.out).toMatch(/module .*aa-standard.*C \(provisional\)/u);
    expect(text.out).toMatch(/plainHelper.*C \(provisional\)/u);
  });

  it('marks a grade provisional when a published role map lacks that path', async () => {
    const root = await repository(true, false, true);
    const listed = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(listed, 'plain-helper')).toMatchObject({ median: 'C', provisional: true });
    expect(scope(listed, 'zz-critical')).not.toHaveProperty('provisional');
    expect(listed.functions.find(({ name }) => name === 'plainHelper')).toMatchObject({ grade: 'C', provisional: true });
    const combined = await answer(root, '--file', ROOT, '--file', 'packages/b', ...FULL_SCOPES);
    expect(combined.grades.provisional).toBe(true);
    const knownPackage = combined.grades.scopes.find(({ path }) => path === 'packages/b');
    expect(knownPackage).toMatchObject({ median: 'C' });
    expect(knownPackage).not.toHaveProperty('provisional');
    const limited = await answer(root, '--file', ROOT, '--file', 'packages/b', '--target', 'B', '--limit', '1');
    expect(limited.grades.scopes).toHaveLength(1);
    expect(limited.grades.provisional).toBe(true);
  });
});
