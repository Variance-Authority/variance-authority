// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { EXTREME } from '@variance-authority/sense/janus-policy';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import type { ScopeFunction } from '@variance-authority/sense/grow-area';
import { prepareCodeMap } from '@variance-authority/sense/code-map';
import { updateSourceIndex } from '@variance-authority/sense/published';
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
const UNASKED = { id: 'two', file: TEST, name: 'also charges' };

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
  const modules = Object.entries(sources).map(([name, fn]) => ({ file: paths(name), blocks: [block(fn, 1, 1, name === 'flexible' ? [0, 1] : [0])] }));
  if (missingRole) modules.push({ file: 'packages/b/src/other.ts', blocks: [block('other', 1, 3, [0])] });
  const cases = { tests: [CASE, UNASKED], modules };
  const root = await checkout({
    suites: {
      unit: cases,
      ...(publishRoles ? {} : { integration: {
        tests: [{ id: 'foreign', file: 'packages/b/src/use.test.ts', name: 'imports a test helper' }],
        modules: [{ file: TEST, blocks: [block('fixtureTest', 1, 1, [0])] }],
      } }),
    },
    grow: {
      slices: [{ glob: paths('flexible'), colour: 'flexible' }],
      support: [ROOT + '/opted-*.ts', paths('plain-helper') + '/'],
    },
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
  readonly functions: readonly ScopeFunction[];
  readonly grades: { readonly median?: string; readonly counts: readonly number[]; readonly scopes: readonly Grade[]; readonly below: number; readonly ignored?: number; readonly ignoredRead?: boolean; readonly provisional?: true };
}

async function answer(root: string, ...args: string[]): Promise<Answer> {
  const result = await grow(root, ...args, '--format', 'json');
  expect([result.code, result.err]).toEqual([0, '']);
  return JSON.parse(result.out) as Answer;
}

const scope = (value: Answer, name: string): Grade | undefined => value.grades.scopes.find(({ path }) => path === paths(name));

async function keepBreak(root: string, file: string, verdict: 'proven' | 'survived'): Promise<void> {
  const source = await readFile(join(root, file), 'utf8');
  const cut = sourceCut(source, file, 'presence')!;
  const row = cut.rows.find(({ kind }) => kind === 'function')!;
  const fn = cut.blocks[row.ordinal]!;
  const site = fineSites(file, source, fn, [fn]).find(({ operator }) => operator === 'bumped')!;
  const key = keptBreakKey(file, { key: regionKey(row), digest: row.digest }, source, fn, site.operator, site);
  const identity = { suite: 'unit', id: CASE.id };
  await keepVerdicts({ root, file: TEST, command: ['node'], cwd: root, policy: EXTREME, cases: new Map([[CASE.name, identity]]) }, {
    deadline: 1000,
    tests: new Map([[CASE.name, { reads: { preconditions: [], modules: [{ module: file, digests: [digestString(source)] }], case: identity }, cases: 1 }]]),
    verdicts: [{ key, test: CASE.name, verdict }],
  });
}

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

  it('labels Node and Maven scopes from named manifests with or without a map', async () => {
    const maven = 'modules/ledger';
    const file = maven + '/src/main/java/Ledger.java';
    const unnamed = 'modules/unnamed';
    const local = unnamed + '/src/local.ts';
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [
        { file: paths('pay'), blocks: [block('pay', 1, 3, [0])] },
        { file, blocks: [block('rate', 2, 2, [0])] },
        { file: local, blocks: [block('local', 1, 1, [0])] },
      ] } },
      edited: {
        [maven + '/pom.xml']: '<project><artifactId>ledger</artifactId></project>\n',
        [unnamed + '/package.json']: '{"private":true}\n',
        [local]: 'export function local() { return 1; }\n',
        [file]: 'public class Ledger {\n  public int rate() { return 1; }\n}\n',
      },
    });
    const args = ['--file', '.', '--target', 'B', ...FULL_SCOPES] as const;
    const unavailable = await answer(root, ...args);
    expect(unavailable.grades).toMatchObject({
      rolesRead: false,
      scopes: expect.arrayContaining([
        expect.objectContaining({ path: '.', level: 'project' }),
        expect.objectContaining({ path: 'packages/a', level: 'package' }),
        expect.objectContaining({ path: ROOT, level: 'folder' }),
      ]),
    });

    const withoutMap = unavailable.grades.scopes.find(({ path }) => path === maven);
    expect.soft(withoutMap).toMatchObject({ level: 'package' });
    expect(withoutMap).not.toHaveProperty('colour');
    expect.soft(unavailable.grades.scopes.find(({ path }) => path === unnamed)).toMatchObject({ level: 'folder' });
    expect(unavailable.grades.scopes).toContainEqual(expect.objectContaining({ path: maven + '/src', level: 'folder' }));

    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    const mapped = await answer(root, ...args);
    expect(mapped.grades).toMatchObject({
      rolesRead: true,
      scopes: expect.arrayContaining([
        expect.objectContaining({ path: '.', level: 'project' }),
        expect.objectContaining({ path: 'packages/a', level: 'package' }),
        expect.objectContaining({ path: maven + '/src', level: 'folder' }),
        expect.objectContaining({ path: unnamed, level: 'folder' }),
      ]),
    });
    expect(mapped.grades.scopes.find(({ path }) => path === maven)).toMatchObject({
      level: 'package', colour: 'standard', colourFrom: 'derived',
    });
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
    try {
      await keepBreak(root, file, 'survived');
      const json = await answer(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
      const flexible = json.functions.find(({ name }) => name === 'flexible');
      expect(flexible).toMatchObject({ grade: 'C', reach: { own: 2 }, strength: { breaks: 1, survived: 1 } });
      expect(flexible).not.toHaveProperty('breaks');
      expect(flexible).not.toHaveProperty('next');
      expect(flexible).not.toHaveProperty('missing');
      const text = await grow(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
      expect(text.out).toContain(file + ':1-1 flexible, 1 line: C');
      expect(text.out).toContain('1 of 1 break survived');
      expect(text.out).not.toMatch(/flexible, 1 line:.*next:/u);
      expect(text.out).not.toContain('bumped');
      expect(text.out).not.toContain('--source ' + file);

      await keepBreak(root, file, 'proven');
      const proved = await answer(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
      const placed = proved.functions.find(({ name }) => name === 'flexible')?.breaks?.[0];
      expect(placed).toMatchObject({
        operator: 'bumped', layers: [{ complete: false, proven: [{ name: CASE.name, id: CASE.id }] }],
      });
      expect(placed?.layers[0]).not.toHaveProperty('missing');
      expect(placed?.layers[0]).not.toHaveProperty('moreMissing');
      const provenText = await grow(root, '--file', ROOT, '--target', 'B', ...FULL_SCOPES);
      expect(provenText.out).toContain('proven by ' + TEST + ': ' + CASE.name);
      expect(provenText.out).not.toContain(UNASKED.name);
      expect(provenText.out).not.toContain('--source ' + file);
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it('lists a below-target folder only when a non-flexible function is below the target', async () => {
    const flexible = paths('flexible');
    const standard = paths('pay');
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [
        { file: flexible, blocks: [block('flexible', 1, 1, [])] },
        { file: standard, blocks: [block('pay', 1, 3, [0])] },
      ] } },
      grow: { slices: [{ glob: flexible, colour: 'flexible' }] },
      edited: {
        'packages/a/package.json': JSON.stringify({ name: 'a', exports: { '.': './src/pay.ts', './flexible': './src/flexible.ts' } }),
        [flexible]: 'export function flexible() { return 1; }\n',
      },
    });
    const scan = await updateSourceIndex(root);
    await prepareCodeMap(root, undefined, scan);

    const satisfied = await answer(root, '--file', ROOT, '--target', 'C', ...FULL_SCOPES);
    expect(satisfied.grades).toMatchObject({ median: 'F', counts: [1, 0, 0, 1, ...Array<number>(8).fill(0)], scopes: [], below: 0 });
    const owed = await answer(root, '--file', ROOT, '--target', 'CC', ...FULL_SCOPES);
    expect(owed.grades).toMatchObject({ median: 'F', below: 2 });
    expect(owed.grades.scopes).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: ROOT, median: 'F' }),
      expect.objectContaining({ path: standard, median: 'C' }),
    ]));
    expect(scope(owed, 'flexible')).toBeUndefined();
  });

  it.each(['packages/a', 'packages/a/'])('applies the %s rule to the directory and its descendants', async (glob) => {
    const standard = paths('split');
    const root = await checkout({
      grow: { slices: [{ glob, colour: 'flexible' }, { glob: standard, colour: 'standard' }] },
    });
    const targeted = await answer(root, '--file', 'packages/a', '--target', 'B', ...FULL_SCOPES);
    expect(targeted.grades.scopes).toEqual([expect.objectContaining({ path: standard, colour: 'standard', colourFrom: 'declared' })]);

    const listed = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(listed, 'rate')).toMatchObject({ colour: 'flexible', colourFrom: 'declared' });
  });

  it('keeps the project path in root rules and target ordering', async () => {
    const top = '!root.ts';
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [
        { file: top, blocks: [block('top', 1, 1, [0])] },
        { file: paths('pay'), blocks: [block('pay', 1, 3, [0])] },
      ] } },
      grow: { slices: [{ glob: top, colour: 'flexible' }, { glob: './', colour: 'standard' }] },
      edited: { [top]: 'export function top() { return 1; }\n' },
    });
    const targeted = await answer(root, '--file', '.', '--target', 'B', ...FULL_SCOPES);
    expect(targeted.grades.scopes.slice(0, 2)).toEqual([
      expect.objectContaining({ path: top, level: 'module', colour: 'standard', colourFrom: 'declared' }),
      expect.objectContaining({ path: '.', level: 'project', colour: 'standard', colourFrom: 'declared' }),
    ]);
    expect(scope(targeted, 'pay')).toMatchObject({ colour: 'standard', colourFrom: 'declared' });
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

    const file = paths('plain-helper');
    try {
      await keepBreak(root, file, 'survived');
      const judged = await answer(root, '--entered-by', TEST + ':charges');
      const helper = judged.functions.find(({ name }) => name === 'plainHelper');
      expect(helper).toMatchObject({ name: 'plainHelper', strength: { breaks: 1, survived: 1 } });
      expect(helper).not.toHaveProperty('breaks');
    } finally {
      await rm(join(cacheRootFor(root), 'proves'), { recursive: true, force: true });
    }
  });

  it('omits the median when a recorded scope contains only ineligible functions', async () => {
    const support = ROOT + '/support';
    const file = support + '/only.ts';
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [
        { file, blocks: [block('only', 1, 1, [0])] },
        { file: paths('pay'), blocks: [block('pay', 1, 3, [])] },
      ] } },
      payTest: "import './support/only.js';\n",
      edited: {
        'packages/a/package.json': JSON.stringify({ name: 'a', exports: './src/pay.ts' }),
        [file]: 'export function only() { return 1; }\n',
      },
    });
    const scan = await updateSourceIndex(root);
    await prepareCodeMap(root, undefined, scan);

    const parent = await answer(root, '--file', ROOT);
    expect(parent.grades).toMatchObject({ median: 'F', counts: [1, ...Array<number>(11).fill(0)] });
    const excluded = await answer(root, '--file', support);
    expect(excluded.functions).toEqual([expect.objectContaining({ name: 'only' })]);
    expect(excluded.grades.counts).toEqual(Array<number>(12).fill(0));
    expect(excluded.grades).not.toHaveProperty('median');
    const text = await grow(root, '--file', support);
    expect(text.out).toContain('Grade under ' + support + ': no function to grade.');
  });

  it('uses a witnessed fix in shallow history and leaves an unwitnessed colour unknown', async () => {
    const root = await repository(true, true);
    const listed = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(scope(listed, 'zz-critical')).toMatchObject({ colour: 'critical' });
    expect(scope(listed, 'aa-standard')).not.toHaveProperty('colour');
    const text = await grow(root, '--file', ROOT, ...FULL_SCOPES);
    expect(text.out).toContain('Fix history is incomplete. Some scope colours are unknown.');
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

  it.each([['a current map', true], ['no map', false]])('leaves a recorded file git ignores out of every grade, and counts it, with %s', async (_, publishRoles) => {
    const pkg = 'packages/a';
    const built = pkg + '/dist/pay.js';
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [
        { file: paths('pay'), blocks: [block('pay', 1, 3, [0])] },
        { file: built, blocks: [block('unused', 1, 1, [])] },
      ] } },
      edited: { '.gitignore': 'dist\n', [pkg + '/package.json']: JSON.stringify({ name: 'a', exports: './src/pay.ts' }) },
    });
    await mkdir(join(root, pkg, 'dist'));
    await writeFile(join(root, built), 'export function unused() { return 1; }\n');
    const scan = await updateSourceIndex(root);
    if (publishRoles) await prepareCodeMap(root, undefined, scan);

    const listed = await answer(root, '--file', pkg, ...FULL_SCOPES);
    expect(listed.grades).toMatchObject({ median: 'C', counts: [0, 0, 0, 1, ...Array<number>(8).fill(0)], ignored: 1 });
    expect(listed.grades.scopes.map(({ path }) => path)).toEqual([pkg, ROOT]);
    expect(listed.functions.find(({ name }) => name === 'unused')).not.toHaveProperty('grade');
    const text = await grow(root, '--file', pkg);
    expect(text.out).toContain('1 recorded file that git ignores is not graded.');
    const source = await answer(root, '--file', ROOT, ...FULL_SCOPES);
    expect(source.grades).not.toHaveProperty('ignored');
    expect(source.grades).not.toHaveProperty('ignoredRead');
  });

  it('asks git about a built file beside a recorded file of a submodule, and says when git does not answer', async () => {
    const pkg = 'packages/a';
    const built = pkg + '/dist/pay.js';
    const vendored = pkg + '/vendor/lib.js';
    const root = await checkout({
      suites: { unit: { tests: [CASE], modules: [
        { file: paths('pay'), blocks: [block('pay', 1, 3, [0])] },
        { file: built, blocks: [block('unused', 1, 1, [])] },
        { file: vendored, blocks: [block('lib', 1, 1, [0])] },
      ] } },
      edited: { '.gitignore': 'dist\n', [pkg + '/package.json']: JSON.stringify({ name: 'a', exports: './src/pay.ts' }) },
    });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    execFileSync('git', ['update-index', '--add', '--cacheinfo', `160000,${head},${pkg}/vendor`], { cwd: root });

    // Not checked out, so nothing on disk says the path is a submodule's: git refuses the question.
    const unread = await answer(root, '--file', pkg, ...FULL_SCOPES);
    expect(unread.grades).toMatchObject({ ignoredRead: false });
    expect(unread.grades).not.toHaveProperty('ignored');
    expect((await grow(root, '--file', pkg)).out).toContain('Git did not say of every recorded file whether it ignores it. Built files may be graded.');

    await mkdir(join(root, pkg, 'vendor'));
    execFileSync('git', ['init', '-q'], { cwd: join(root, pkg, 'vendor') });
    const read = await answer(root, '--file', pkg, ...FULL_SCOPES);
    expect(read.grades).toMatchObject({ median: 'C', ignored: 1 });
    expect(read.grades).not.toHaveProperty('ignoredRead');

    await writeFile(join(root, pkg, 'vendor', '.gitignore'), 'lib.js\n');
    expect((await answer(root, '--file', pkg, ...FULL_SCOPES)).grades).toMatchObject({ median: 'C', ignored: 2 });
  });
});
