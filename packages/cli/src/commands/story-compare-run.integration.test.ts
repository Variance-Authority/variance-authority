import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { main } from '../bin.js';
import { GROWTH_LIMIT } from './story-growth.js';
import { CALL_LIMIT } from './story-rows.js';
import type { ComparedRun } from './story-compare-run.js';

/** What `--repeats` says a round holds, as the addon says it. */
const ROUND_LIMIT = "a round runs until the next begins, so it can hold work of a generator's or a stored callback's caller, or of another call of the same function";
const repository = resolve(import.meta.dirname, '../../../..');
const vitest = dirname(createRequire(import.meta.url).resolve('vitest/package.json'));

/** `src/pay.js`: what it hands `charge`, and how many objects it opens before a later case. */
const pay = (rate: number, opened: string) => [
  "import { charge, open } from './charge.js';",
  `export const pay = (total) => charge(${rate}, total);`,
  `export const prepare = () => ${opened};`,
  '',
].join('\n');

/** `src/give.js` at the base, and at the head: `rate` returns 2, `check` throws another message, `roll` stays random, and `keep` moved down a line and renamed its local. */
const give = (head: boolean) =>
  [
    `export function rate(kind) { const r = ${head ? 2 : 1}; return r; }`,
    `export function check(at) { if (at > 0) throw new RangeError('over by ${head ? 2 : 1}'); return at; }`,
    'export function roll() { return Math.random(); }',
    ...(head
      ? ['', 'export function keep(n) {', '  const doubled = n * 2;', '  return doubled;', '}']
      : ['export function keep(n) { const twice = n * 2; return twice; }']),
    '',
  ].join('\n');

const FILES: Record<string, string> = {
  '.gitignore': 'node_modules/\n',
  'package.json': '{ "type": "module" }\n',
  'vitest.config.js': [
    "import { withTestSelection } from '@variance-authority/sense/vitest';",
    "export default withTestSelection({ test: { include: ['src/*.test.js'] } });",
    '',
  ].join('\n'),
  'src/charge.js': [
    'export function charge(rate, total) { return total; }',
    'export function open(drawer) { return 1; }',
    'export function tick(at) { return at; }',
    'export function tag(name) { return name; }',
    "export function route(app) { if (app.routes === undefined) return 'none'; return 'some'; }",
    'export function stamp(at) { return 1; }',
    '',
  ].join('\n'),
  'src/pay.js': pay(1, 'open({})'),
  'src/give.js': give(false),
  'src/give.test.js': [
    "import { expect, test } from 'vitest';",
    "import { check, keep, rate, roll } from './give.js';",
    "test('rates', () => expect(rate('a')).toBeGreaterThan(0));",
    "test('checks', () => expect(() => check(1)).toThrow(RangeError));",
    "test('rolls', () => expect(roll()).toBeLessThan(1));",
    "test('keeps', () => expect(keep(2)).toBe(4));",
    '',
  ].join('\n'),
  'src/pay.test.js': [
    "import { expect, test } from 'vitest';",
    "import { route, stamp } from './charge.js';",
    "import { pay, prepare } from './pay.js';",
    "test('charges', () => expect(pay(10)).toBe(10));",
    "test('charges again', () => expect(pay(10)).toBe(10));",
    "test('prepares', () => expect(prepare()).toBe(1));",
    "test('routes', () => expect(route({ routes: [1] })).toBe('some'));",
    "test('stamps', () => expect(stamp(process.hrtime.bigint())).toBe(1));",
    '',
  ].join('\n'),
  'src/bill.js': [
    'const rate = (kind) => kind.length;',
    'const price = (item) => item * rate("full");',
    'export function bill(items) {',
    '  let total = 0;',
    '  for (const item of items) {',
    '    total += price(item);',
    '  }',
    '  return total;',
    '}',
    '',
  ].join('\n'),
  'src/bill.test.js': [
    "import { expect, test } from 'vitest';",
    "import { bill } from './bill.js';",
    "test('bills three', () => expect(bill([1, 2, 3])).toBe(24));",
    "test('bills one', () => expect(bill([1])).toBe(4));",
    '',
  ].join('\n'),
  'src/match.js': [
    'export function match(left, right) {',
    '  return left.filter((one) => right.some((other) => other === -one));',
    '}',
    '',
  ].join('\n'),
  'src/match.test.js': [
    "import { expect, test } from 'vitest';",
    "import { match } from './match.js';",
    "test('matches three', () => expect(match([1, 2, 3], [1, 2, 3])).toEqual([]));",
    "test('matches six', () => expect(match([1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6])).toEqual([]));",
    '',
  ].join('\n'),
  // Handed a count, not a list: the size is read from the loop that builds the items.
  'src/pairs.js': [
    'export function pairs(count) {',
    '  const items = [];',
    '  for (let at = 0; at < count; at += 1) items.push(at % 7);',
    '  let same = 0;',
    '  for (const one of items) {',
    '    for (const other of items) {',
    '      if (one === other) same += 1;',
    '    }',
    '  }',
    '  return same;',
    '}',
    '',
  ].join('\n'),
  'src/pairs.test.js': [
    "import { expect, test } from 'vitest';",
    "import { pairs } from './pairs.js';",
    'for (const count of [14, 42, 126]) test(`pairs ${count}`, () => expect(pairs(count)).toBeGreaterThan(0));',
    '',
  ].join('\n'),
  'src/twice.test.js': [
    "import { expect, test } from 'vitest';",
    "import { pairs } from './pairs.js';",
    'for (const count of [14, 42]) test(`twice ${count}`, () => expect(pairs(count)).toBeGreaterThan(0));',
    '',
  ].join('\n'),
  // A story keeps 4,096 handed lines: `tag` is the last one kept where `prepare` opens one object, and past the end where it opens two.
  'src/long.test.js': [
    "import { expect, test } from 'vitest';",
    "import { tag, tick } from './charge.js';",
    "import { prepare } from './pay.js';",
    "test('tags last', () => { prepare(); for (let at = 0; at < 4094; at += 1) tick(at % 2); expect(tag('x')).toBe('x'); });",
    "test('ticks on', () => { for (let at = 0; at < 5000; at += 1) tick(at % 2); expect(tag('x')).toBe('x'); });",
    '',
  ].join('\n'),
};

describe('a served change compared over a whole run, on the stories Vitest writes', () => {
  let root: string;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'ignore' });
  const command = [process.execPath, join(vitest, 'vitest.mjs'), 'run'];
  const record = (label: string, ...run: string[]) =>
    execFileSync(run[0]!, run.slice(1), { cwd: root, stdio: 'pipe', env: { ...process.env, VARIANCE_AUTHORITY_STORY: label } });
  const compare = async (labels: string): Promise<ComparedRun> => {
    let out = '';
    expect(await main(['story', '--compare', labels, '--root', root, '--format', 'json'], { out: (text) => (out += text), err: () => {} })).toBe(0);
    return (JSON.parse(out) as { run: ComparedRun }).run;
  };

  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'va-story-run-')));
    mkdirSync(join(root, 'src'));
    mkdirSync(join(root, 'node_modules', '@variance-authority'), { recursive: true });
    symlinkSync(vitest, join(root, 'node_modules', 'vitest'));
    symlinkSync(join(repository, 'packages/sense'), join(root, 'node_modules', '@variance-authority', 'sense'));
    for (const [file, text] of Object.entries(FILES)) writeFileSync(join(root, file), text);
    git('init', '-q');
    git('config', 'user.email', 'a@b.c');
    git('config', 'user.name', 'a');
    git('add', '.');
    git('commit', '-qm', 'base');
    git('tag', 'base');
    writeFileSync(join(root, 'src/pay.js'), pay(2, 'open({}) && open({ more: 1 })'));
    writeFileSync(join(root, 'src/give.js'), give(true));
    git('commit', '-qam', 'head');
    const janus = [process.execPath, join(repository, 'packages/cli/dist/bin.js'), 'janus', '--since', 'base', '--file', 'src/pay.js', '--', ...command];
    record('head', ...command, 'src/pay.test.js');
    record('base', ...janus, 'src/pay.test.js');
    for (const label of ['one', 'two', 'one', 'two']) record(label, ...command, 'src/pay.test.js');
    record('part', ...command, 'src/pay.test.js', '-t', 'routes');
    record('long', ...command, 'src/long.test.js');
    record('long-base', ...janus, 'src/long.test.js');
    record('bill', ...command, 'src/bill.test.js');
    record('match', ...command, 'src/match.test.js');
    record('match', ...command, 'src/match.test.js');
    record('pairs', ...command, 'src/pairs.test.js');
    record('twice', ...command, 'src/twice.test.js');
    const served = [process.execPath, join(repository, 'packages/cli/dist/bin.js'), 'janus', '--since', 'base', '--file', 'src/give.js', '--', ...command];
    for (const label of ['give-head', 'give-base', 'give-head', 'give-base']) record(label, ...(label === 'give-head' ? command : served), 'src/give.test.js');
  }, 120_000);

  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('names the loop whose every round made the same visits, from the story a run wrote, and none that went round once', async () => {
    const repeats = async (name: string): Promise<unknown> => {
      let out = '';
      const asked = ['story', '--name', name, '--repeats', '--root', root, '--format', 'json'];
      expect(await main(asked, { out: (text) => (out += text), err: () => {} })).toBe(0);
      return (JSON.parse(out) as { repeats: unknown }).repeats;
    };

    expect(await repeats('bills three')).toEqual({
      loops: 1,
      found: [{ at: 'src/bill.js#bill/for#0/body', file: 'src/bill.js', name: 'bill', startLine: 5, endLine: 7, rounds: 3, same: 3, again: 6, fewest: 3, most: 3 }],
      limit: ROUND_LIMIT,
    });
    expect(await repeats('bills one')).toEqual({ loops: 0, found: [], limit: ROUND_LIMIT });
  });

  it('names the callback whose work outgrew its list, across the stories a run wrote, each read at its newest', async () => {
    let out = '';
    const asked = ['story', '--file', 'src/match.test.js', '--growth', '--root', root, '--format', 'json'];
    expect(await main(asked, { out: (text) => (out += text), err: () => {} })).toBe(0);
    const call = (length: number, test: string) => ({ list: 'left', length, visits: length * length, file: 'src/match.test.js', test });
    expect(JSON.parse(out)).toEqual({
      growth: {
        stories: 2, partial: 0, unresolved: 0, older: 0, clipped: 0, handed: 1, compared: 1, grown: 1,
        found: [{
          at: 'src/match.js#match/filter.arg0/some.arg0/entry', file: 'src/match.js', name: 'match/filter.arg0/some.arg0', startLine: 2, endLine: 2,
          beyond: 18, less: call(3, 'matches three'), more: call(6, 'matches six'),
        }],
        limit: GROWTH_LIMIT,
      },
    });
  });

  it('reads the size of a family handed no list from the loop that walks its input, and names the region that outgrew it', async () => {
    let out = '';
    const asked = ['story', '--file', 'src/pairs.test.js', '--growth', '--root', root, '--format', 'json'];
    expect(await main(asked, { out: (text) => (out += text), err: () => {} })).toBe(0);
    const { growth } = JSON.parse(out) as { growth: { handed: number; sized: { sized: number; grown: { path: string; slope: number; runs: { size: number }[] }[] } } };
    expect(growth).toMatchObject({ handed: 0, sized: { sized: 1, unsized: { few: 0, unshared: 0, narrow: 0, unplaced: 0 } } });
    // The first loop walks the list once, so the runs are 1, 3 and 9 times its size; what the inner loop runs is its square.
    expect(growth.sized.grown.map(({ path }) => path).sort()).toEqual(['for#1/body/for#0/body', 'for#1/body/for#0/body/if#0/else', 'for#1/body/for#0/body/if#0/then'].sort());
    const inner = growth.sized.grown.find(({ path }) => path === 'for#1/body/for#0/body')!;
    expect(inner).toMatchObject({ file: 'src/pairs.js', name: 'pairs', runs: [{ test: 'pairs 14', visits: 196 }, { test: 'pairs 42', visits: 1764 }, { test: 'pairs 126', visits: 15876 }] });
    expect(inner.runs.map(({ size }) => size)).toEqual([1, expect.closeTo(3, 6), expect.closeTo(9, 6)]);
    expect(inner.slope).toBeCloseTo(2, 6);
  });

  it('gives a family run at two sizes no size, and counts it as too few', async () => {
    let out = '';
    const asked = ['story', '--file', 'src/twice.test.js', '--growth', '--root', root, '--format', 'json'];
    expect(await main(asked, { out: (text) => (out += text), err: () => {} })).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ growth: { handed: 0, sized: { sized: 0, unsized: { few: 1, unshared: 0, narrow: 0, unplaced: 0 }, grown: [] } } });
  });

  it('names the caller that calls once per item into a callback that walks every item, from the stories a run wrote', async () => {
    let out = '';
    const asked = ['story', '--file', 'src/match.test.js', '--amplifiers', '--root', root, '--format', 'json'];
    expect(await main(asked, { out: (text) => (out += text), err: () => {} })).toBe(0);
    const { amplifiers } = JSON.parse(out) as { amplifiers: { edges: number; found: unknown[] } };
    expect(amplifiers).toMatchObject({ stories: 2, partial: 0, unresolved: 0, unreadable: 0, limit: CALL_LIMIT });
    expect(amplifiers.found).toHaveLength(Math.min(amplifiers.edges, 20));
    expect(amplifiers.found[0]).toEqual({
      caller: { file: 'src/match.js', name: 'match', startLine: 1, endLine: 3 },
      callee: { file: 'src/match.js', name: 'match/filter.arg0', startLine: 2, endLine: 2 },
      stories: 2, beyond: 3 * 4 - 4 + 6 * 7 - 7, callsPerEntry: [3, 6], visitsPerCall: [4, 7], quadratic: false, driven: false, growing: 0, growingIn: [],
      worst: [
        { file: 'src/match.test.js', name: 'matches six', callsPerEntry: 6, visitsPerCall: 7 },
        { file: 'src/match.test.js', name: 'matches three', callsPerEntry: 3, visitsPerCall: 4 },
      ],
      scale: [],
    });
  });

  it('names the value the change hands another file, under green tests, once for the cases it reached', async () => {
    const run = await compare('head,base');

    expect(run.entries.find(({ cases }) => cases === 2)).toMatchObject({
      first: { sides: ['head'], said: 'handed rate=2, total=10' },
      against: [{ sides: ['base'], said: 'handed rate=1, total=10' }],
      threw: { head: 0, base: 0 },
      open: { file: 'src/pay.test.js', name: 'charges' },
    });
    expect(run.single).toBe(5);
  });

  it('separates nothing in a case whose objects are only numbered later', async () => {
    const run = await compare('head,base');

    expect(run.entries.map(({ open }) => open.name)).not.toContain('routes');
    expect(run).toMatchObject({ cases: 5, parted: 3, same: 1 });
  });

  it('cannot tell a case that differs only inside the served file, and names the file', async () => {
    expect((await compare('head,base')).cannotTell).toEqual({ cases: 1, leftOut: [{ file: 'src/pay.js', cases: 1 }], incomplete: 0 });
  });

  it('counts the cases one label did not run, and does not compare them', async () => {
    expect(await compare('head,part')).toMatchObject({ cases: 1, same: 1, missing: { head: 0, part: 4 } });
  });

  it('says a story was cut off, both where nothing separates the case and where a difference may be the cut', async () => {
    const run = await compare('long,long-base');

    expect(run).toMatchObject({ cases: 2, parted: 1, cannotTell: { cases: 1, incomplete: 1 } });
    expect(run.entries).toMatchObject([{ cases: 1, incomplete: 1, open: { name: 'tags last' } }]);
  });

  it('separates nothing between two readings of one side on each label, and counts the value that changes every run', async () => {
    expect(await compare('one,two')).toMatchObject({ cases: 5, parted: 0, same: 5, single: 0, entries: [], unsteady: { places: 0, said: 4 } });
  });

  it('names the function a served change made return another primitive, under green tests, and both values', async () => {
    expect((await compare('give-head,give-base')).entries.find(({ open }) => open.name === 'rates')).toMatchObject({
      cases: 1,
      first: { sides: ['give-head'], said: 'gave rate=2' },
      against: [{ sides: ['give-base'], said: 'gave rate=1' }],
      threw: { 'give-head': 0, 'give-base': 0 },
    });
  });

  it('names the function a served change made throw another error the test catches, and both errors', async () => {
    expect((await compare('give-head,give-base')).entries.find(({ open }) => open.name === 'checks')).toMatchObject({
      cases: 1,
      first: { sides: ['give-head'], said: "threw check=RangeError 'over by 2'" },
      against: [{ sides: ['give-base'], said: "threw check=RangeError 'over by 1'" }],
    });
  });

  it('counts a returned value that changes on every reading of each label, and does not list it', async () => {
    const run = await compare('give-head,give-base');

    expect(run.entries.map(({ open }) => open.name)).not.toContain('rolls');
    expect(run.unsteady.said).toBe(4);
  });

  it('parts no case by a served file that only moved a function down and renamed its local', async () => {
    const run = await compare('give-head,give-base');

    expect(run.entries.map(({ open }) => open.name).sort()).toEqual(['checks', 'rates']);
    expect(run).toMatchObject({ cases: 4, parted: 2, same: 2, cannotTell: { cases: 0, leftOut: [] } });
  });
});
