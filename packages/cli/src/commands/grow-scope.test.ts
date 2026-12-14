// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import { readFile, rm } from 'node:fs/promises';
import { digestString } from '@variance-authority/core/format';
import { join } from 'node:path';
import { EXTREME, cacheRootFor, scopeAnswer, type GrowAreaOf } from '@variance-authority/sense/test-selection';
import { formatScope } from './grow-scope-text.js';
import { keepVerdicts } from '../../../sense/src/janus/kept.js'; // sense publishes no writer of kept verdicts
import { INDEX, PAY, block, growFixture } from './grow.fixture.js';

const { checkout, grow } = growFixture();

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

  it('says each function on one line with its counts, a page of them whatever `--limit`, which cuts names alone', async () => {
    const root = await checkout();
    const { code, out } = await grow(root, '--file', 'packages/a', '--limit', '2');
    expect(code).toBe(0);
    expect(out).toContain([
      'Functions under packages/a, longest first: 6 of 6.',
      '  packages/a/src/pay.ts:5-10 fee, 6 lines: C, next: breaks a kept `proves` verdict caught; 0 own cases, 1 case of other packages; no story; no verdict',
      '  packages/a/src/pay.ts:1-3 pay, 3 lines: D, next: a case that enters every region; not entered: 2; 1 own case; no story; no verdict',
      '  packages/a/src/pay.ts:12-14 refund, 3 lines: F, next: a case that enters it; 0 own cases; no story; no verdict',
    ].join('\n'));
    // The grade of the folder is the median of the modules, the lower middle one where two stand, with the functions at each grade.
    expect(out).toContain('Grade under packages/a: C, by the median of the level below. F 1, D 1, C 4, a file\'s own top-level code counting as one function.');
    expect(out).toContain('  package packages/a: C; F 1, D 1, C 4');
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
      '  variance proves --file packages/a/src/pay.test.ts --source packages/a/src/pay.ts -- <command>',
      '  variance proves --file packages/b/src/use.test.ts --source packages/a/src/rate.ts -- <command>',
      '  and 1 more file; --limit widens it.',
    ].join('\n'));
  });

  it('counts the breaks a kept `proves` verdict judged in a function, and those that survived, and asks no `proves` of its file', async () => {
    const root = await checkout();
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
    expect(out).toContain('  packages/a/src/pay.ts:5-10 fee, 6 lines: C, next: breaks a kept `proves` verdict caught; 0 own cases, 1 case of other packages; no story; 1 of 2 breaks survived');
    expect(out).toContain('Not read: 2 files no `proves` verdict judged:');
    expect(out).not.toContain('--source packages/a/src/pay.ts');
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
    const text = formatScope({ read: ['unit'], refused: [], scope: { ...scope, under: ['src'] } }, 'text');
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
