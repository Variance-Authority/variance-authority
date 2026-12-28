// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { recordChecks } from '@variance-authority/sense/journal';
import { readHanded, storyDirectory, type Handed, type StoryEntry } from '@variance-authority/sense/story';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { distanceToSource } from '@variance-authority/sense/covering';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { describe, expect, it, vi } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { PAY, block, growFixture } from './grow.fixture.js';

const TOTAL = 'packages/a/src/total.ts';
const CHECKOUT = 'packages/a/src/checkout.ts';
const NEAR = 'packages/a/src/total.test.ts';
const FAR = 'packages/b/src/checkout.test.ts';
const ALSO_FAR = 'packages/b/src/z-checkout.test.ts';
const ORDER = 'packages/b/src/order.ts';
const OUTER = 'packages/b/src/order.test.ts';
const CYCLE = 'first-cycle';
const total = [
  'export function total(cart: { fee: number }): number {',
  '  if (cart.fee === 0) {',
  '    return 7;',
  '  }',
  '  return cart.fee;',
  '}',
  '',
].join('\n');
const totalWithEarlyReturn = [
  'export function total(cart: { fee: number; skip?: boolean }): number {',
  '  if (!cart.skip) {',
  '    void cart.fee;',
  '    if (cart.fee === 0) {',
  '      return 7;',
  '    }',
  '  }',
  '  return cart.fee;',
  '}',
  '',
].join('\n');
const checkoutText = 'import { total } from "./total";\nexport function checkout(fee: number) {\n  return total({ fee });\n}\n';

const told = vi.hoisted(() => ({ entries: [] as StoryEntry[], routes: new Map<string, Handed>() }));
vi.mock('@variance-authority/sense/story', async (importActual) => ({
  ...(await importActual<typeof import('@variance-authority/sense/story')>()),
  listStories: () => told.entries,
  readHanded: vi.fn((_root: string, path: string) => told.routes.get(path)!),
}));

vi.mock('@variance-authority/sense/covering', async (importActual) => {
  const actual = await importActual<typeof import('@variance-authority/sense/covering')>();
  return { ...actual, distanceToSource: vi.fn(actual.distanceToSource) };
});

const { checkout, grow } = growFixture();
const tests = [{ id: 'near', file: NEAR, name: 'adds a fee' }, { id: 'far', file: FAR, name: 'checks out without a fee' }];
const another = { id: 'also-far', file: ALSO_FAR, name: 'also checks out without a fee' };
const outer = { id: 'outer', file: OUTER, name: 'places an order with a credit' };

async function recorded({
  tie = false, skipGuard = false, loaded = false, undeclared = false, truthinessAfter = false,
  guard = 'cart.fee === 0',
  fees = [5, 0] as readonly [number | string, number | string, number?],
  branchTaken = true,
} = {}) {
  const [nearFee, farFee, outerFee] = fees;
  const cases = [...(tie ? [another, ...tests] : tests), ...(outerFee === undefined ? [] : [outer])];
  const feeType = typeof nearFee;
  const body = feeType === 'string'
    ? total.replace('cart: { fee: number }): number', '{ fee }: { fee: string }): number | string').replace('return cart.fee;', 'return fee;')
    : skipGuard ? totalWithEarlyReturn : total;
  const guarded = body.replace('cart.fee === 0', guard);
  const source = truthinessAfter ? guarded.replace('  return fee;', '  if (fee) return fee;\n  return fee;') : guarded;
  const checkoutSource = checkoutText.replace('fee: number', `fee: ${feeType}`);
  const all = cases.map((_, at) => at);
  const remote = all.filter((at) => cases[at]!.file !== NEAR);
  const entry = { ...block('total', 1, source.trimEnd().split('\n').length, all), ...(loaded ? { loaded: true as const } : {}) };
  const totalBlocks = skipGuard
    ? [entry, block('total', 3, 6, remote, 'branch', 'if#0/then'), block('total', 5, 5, remote, 'branch', 'if#0/then/if#0/then')]
    : [
      entry, block('total', 3, 3, branchTaken ? remote : [], 'branch', 'if#0/then'),
      ...(truthinessAfter ? [block('total', 5, 5, remote, 'branch', 'if#1/then')] : []),
    ];
  const flow = block('checkout', 2, 4, remote);
  const orderSource = 'import { checkout } from "../../a/src/checkout";\nexport const order = (fee: number) => checkout(fee);\n';
  const modules = [
    { file: TOTAL, text: source, blocks: totalBlocks },
    { file: CHECKOUT, text: checkoutSource, blocks: [flow] },
    ...(outerFee === undefined ? [] : [{ file: ORDER, text: orderSource, blocks: [block('order', 2, 2, [cases.length - 1])] }]),
  ];
  const index = { tests: cases, modules: modules.map(({ file, blocks }) => ({ file, blocks })) };
  const flowTest = `import { checkout } from "../../a/src/checkout";\nvoid checkout(${JSON.stringify(farFee)});\n`;
  const root = await checkout({
    ...(undeclared ? { undeclared: true } : {}),
    later: {
      pay: PAY,
      add: {
        [TOTAL]: source,
        [CHECKOUT]: checkoutSource,
        [NEAR]: `import { total } from "./total";\nvoid total({ fee: ${JSON.stringify(nearFee)}${skipGuard ? ', skip: true' : ''} });\n`,
        [FAR]: flowTest,
        ...(tie ? { [ALSO_FAR]: flowTest } : {}),
        ...(outerFee === undefined ? {} : {
          [ORDER]: orderSource,
          [OUTER]: `import { order } from "./order";\nvoid order(${outerFee});\n`,
        }),
      },
      suites: { unit: index },
    },
  });
  const coverageModule = (file: string, text: string, blocks: readonly ReturnType<typeof block>[]) => ({
    file, sourceDigest: digestString(text), instrumented: true,
    blocks: blocks.map(({ crossings, ...region }, ordinal) => ({
      ...region, ordinal, digest: `block:${file}:${ordinal}`, testFiles: crossings.map(({ test }) => cases[test]!.file),
    })),
  });
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const coverageFile = testCoverageFile(root, undeclared ? {} : { suite: 'unit' });
  await rm(coverageFile);
  const finished = cases.map(({ file }) => ({ file, complete: true, preconditions: [] }));
  await landRun(coverageFile, {
    version: 3, instrumentation: 'fixture-instrumentation', commit, storyRun: CYCLE,
    tests: finished, modules: modules.map(({ file, text, blocks }) => coverageModule(file, text, blocks)),
  }, root, undefined, { fresh: encodeAsSetExecutionIndex(index), run: { tests: finished, commit } });
  await updateSourceIndex(root);
  const rerunNearWithoutStory = async (complete: boolean, keepCases = true) => {
    await writeFile(join(root, NEAR), 'import { total } from "./total";\nvoid total({ fee: 0 });\n');
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-am', 'near pays no fee'], { cwd: root });
    const next = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const blocks = [block('total', 1, 6, [0]), block('total', 3, 3, [0], 'branch', 'if#0/then')];
    const near = { file: NEAR, complete, preconditions: [] };
    await landRun(coverageFile, {
      version: 3, instrumentation: 'fixture-instrumentation', commit: next,
      tests: [near], modules: [coverageModule(TOTAL, source, blocks)],
    }, root, undefined, keepCases ? {
      fresh: encodeAsSetExecutionIndex({ tests: [tests[0]!], modules: [{ file: TOTAL, blocks }] }),
      run: { tests: [near], commit: next },
    } : undefined);
  };
  return { root, cases, fees, coverageFile, index, rerunNearWithoutStory };
}

function recordStories(
  { coverageFile, cases, fees }: Awaited<ReturnType<typeof recorded>>,
  near: 'whole' | 'partial' | 'missing' | 'foreign' | 'unstamped' | 'stopped' = 'whole',
  omitted?: 'historical' | 'current',
): void {
  const folder = storyDirectory(coverageFile);
  told.entries = [];
  told.routes.clear();
  for (const test of [...cases].reverse()) {
    if (test.id === 'near' && near === 'missing') continue;
    const path = test.id === 'near' && near === 'foreign'
      ? join(folder, '..', 'elsewhere.stories', `${test.id}.story`)
      : join(folder, `${test.id}.story`);
    told.entries.push({ file: test.file, name: test.name, path, visits: 1, ...(test.id === 'near' && near === 'unstamped' ? {} : { storyRun: CYCLE }), ...(test.id === 'near' && near === 'stopped' ? { stopped: true } : {}) });
    const route = (said: readonly string[]): Handed => ({
      partial: test.id === 'near' && near === 'partial',
      unordered: new Set(),
      handed: new Map([[`${TOTAL}\0total\0${1}`, said]]),
    });
    const fee = fees[test.id === 'near' ? 0 : test.id === 'outer' ? 2 : 1];
    const withFee = typeof fee === 'string' ? `handed fee='${fee}'` : `handed cart=ref1 Object, cart.fee=${fee}`;
    const withoutFee = 'handed cart=ref1 Object';
    told.routes.set(path, route(test.id === 'near' && omitted === 'current' ? [withFee, withoutFee] : [withFee]));
    if (test.id === 'near' && omitted === 'historical') {
      const earlier = join(folder, 'earlier-near.story');
      told.entries.push({ file: test.file, name: test.name, path: earlier, visits: 1 });
      told.routes.set(earlier, route([withoutFee]));
    }
  }
}

async function feeValues(root: string, parameter = 'cart.fee', ...argv: string[]) {
  const got = await grow(root, '--file', TOTAL, '--function', 'total', '--format', 'json', ...argv);
  expect(got.err).toBe('');
  expect(got.code).toBe(0);
  const answer = JSON.parse(got.out) as { values: { params: { name: string; unnoted?: number; handed: { class: string; cases: number }[] }[] }[] };
  return answer.values[0]?.params.find(({ name }) => name === parameter);
}

async function handed(root: string, parameter?: string) {
  return (await feeValues(root, parameter))?.handed;
}

describe('variance grow --function, where each class was handed', () => {
  it('names the farther file that alone hands zero and the nearer file that covers the guard line', async () => {
    const fixture = await recorded();
    const { root } = fixture;
    recordStories(fixture);
    const args = ['--file', TOTAL, '--line', '2', '--root', root, '--suite', 'unit', '--hops', '--format', 'json'];
    const reach = await covering(parseCoveringArgs(readFlags(args, 'covering', flagsFor('covering'), synopsisFor('covering'))));
    expect(reach.files?.map(({ file, hops }) => [file, hops])).toEqual([[NEAR, 1], [FAR, 2]]);

    expect(await handed(root)).toMatchObject([
      { class: '0', cases: 1, nearest: { file: FAR, hops: 2 }, farther: { file: NEAR, hops: 1, line: 2 } },
      { class: 'num', cases: 1, nearest: { file: NEAR, hops: 1 } },
    ]);
    const { out } = await grow(root, '--file', TOTAL, '--function', 'total');
    expect(out).toContain(`0 was handed only farther away by ${FAR}`);
    expect(out).toContain(`${NEAR} covers guard line 2`);
  });

  it('compares a handed class with the nearest file that enters the guard line', async () => {
    const fixture = await recorded({ guard: 'cart.fee < 1', fees: [1, 0, -1] });
    recordStories(fixture);

    const values = await handed(fixture.root);
    expect(values).toMatchObject([
      { class: '0', cases: 1, nearest: { file: FAR, hops: 2 } },
      { class: 'neg', cases: 1, nearest: { file: OUTER, hops: 3 } },
      { class: 'num', cases: 1, nearest: { file: NEAR, hops: 1 } },
    ]);
    expect(values?.find(({ class: kind }) => kind === 'neg')).toMatchObject({
      farther: { file: NEAR, hops: 1, line: 2 },
    });
  });

  it('uses the exact explicit snapshot for locality without lending it to a different index path', async () => {
    const fixture = await recorded({ undeclared: true });
    const { root, coverageFile, index } = fixture;
    recordStories(fixture);
    const explicit = coverageFile + '.other';
    await writeFile(explicit, encodeAsSetExecutionIndex(index));

    const exact = await feeValues(root, 'cart.fee', '--execution', coverageFile);
    expect(exact?.handed[0]).toMatchObject({
      class: '0', cases: 1, nearest: { file: FAR, hops: 2 }, farther: { file: NEAR, hops: 1, line: 2 },
    });
    const separate = await feeValues(root, 'cart.fee', '--execution', explicit);
    expect(separate?.handed).toMatchObject([{ class: '0', cases: 1 }, { class: 'num', cases: 1 }]);
    expect(separate?.handed[0]).not.toHaveProperty('nearest');
    expect(separate?.handed[0]).not.toHaveProperty('farther');
  });

  it('walks distances only for files with functions named in the question', async () => {
    const fixture = await recorded();
    recordStories(fixture);
    vi.mocked(distanceToSource).mockClear();

    const got = await grow(fixture.root, '--file', TOTAL, '--file', CHECKOUT, '--function', 'total', '--format', 'json');
    expect(got.err).toBe('');
    expect(got.code).toBe(0);
    expect(vi.mocked(distanceToSource).mock.calls.map(([, target]) => target)).toEqual([{ file: TOTAL }]);
  });

  it('keeps historical Values when the runs sidecar is invalid', async () => {
    const fixture = await recorded();
    recordStories(fixture);
    await writeFile(commitRunsFile(fixture.coverageFile), '[]');

    const values = await handed(fixture.root);
    expect(values?.map(({ class: kind, cases, nearest, farther }) => [kind, cases, nearest, farther]))
      .toEqual([['0', 1, undefined, undefined], ['num', 1, undefined, undefined]]);
  });

  it('keeps historical Values when the snapshot cannot be read for distance', async () => {
    const fixture = await recorded();
    recordStories(fixture);
    vi.mocked(distanceToSource).mockRejectedValueOnce(new Error('the snapshot disappeared during the hop walk'));

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1 });
    expect(zero).not.toHaveProperty('nearest');
  });

  it.each(['replaced', 'missing'] as const)('discards hop results if the snapshot is %s during the walk', async (state) => {
    const fixture = await recorded();
    recordStories(fixture);
    const actualHops = vi.mocked(distanceToSource).getMockImplementation()!;
    vi.mocked(readHanded).mockClear();
    let routesBeforeChange: readonly string[] = [];
    vi.mocked(distanceToSource).mockImplementationOnce(async (...args) => {
      const answer = await actualHops(...args);
      routesBeforeChange = vi.mocked(readHanded).mock.calls.map(([, path]) => path);
      const [snapshot] = args;
      if (state === 'missing') await rm(snapshot);
      else {
        const replacement = `${snapshot}.replacement`;
        await writeFile(replacement, 'a different snapshot');
        await rename(replacement, snapshot);
      }
      return answer;
    });

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1 });
    expect(zero).not.toHaveProperty('nearest');
    expect([...routesBeforeChange].sort()).toEqual(told.entries.map(({ path }) => path).sort());
  });

  it.each([
    ['historical', { farther: { file: NEAR, hops: 1, line: 2 } }],
    ['current', { reachUnknown: true }],
  ] as const)('counts an omitted movement on a %s story and compares only current movements', async (omitted, place) => {
    const fixture = await recorded();
    recordStories(fixture, 'whole', omitted);

    const fee = await feeValues(fixture.root);
    expect(fee?.unnoted).toBe(1);
    expect(fee?.handed.find(({ class: kind }) => kind === '0')).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, ...place });
  });

  it('requires complete retained readings to say a class was handed only farther away', async () => {
    const fixture = await recorded();
    recordStories(fixture);
    const near = told.entries.find(({ file }) => file === NEAR)!;
    const route = told.routes.get(near.path)!;
    told.entries = told.entries.filter(({ file }) => file !== NEAR);
    // The writer could have dropped an earlier reading of this same case and cycle that handed zero.
    for (let at = 0; at < 16; at += 1) {
      const reading = { ...near, path: join(near.path, '..', `near-${at}.story`), retentionReached: true };
      told.entries.push(reading);
      told.routes.set(reading.path, route);
    }

    const values = await handed(fixture.root);
    expect(values).toMatchObject([
      { class: '0', cases: 1, nearest: { file: FAR, hops: 2 }, reachUnknown: true },
      { class: 'num', cases: 1, nearest: { file: NEAR, hops: 1 } },
    ]);
    expect(values?.[0]).not.toHaveProperty('farther');
  });

  it.each(['missing', 'partial', 'foreign', 'unstamped'] as const)('leaves locality unknown when the nearer story is %s', async (near) => {
    const fixture = await recorded();
    recordStories(fixture, near);
    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, reachUnknown: true });
    expect(zero).not.toHaveProperty('farther');
  });

  it.each([true, false])('does not use a nearer case’s previous story after it ran again without a story (whole file: %s)', async (complete) => {
    const fixture = await recorded();
    recordStories(fixture);
    await fixture.rerunNearWithoutStory(complete);

    const args = ['--file', TOTAL, '--line', '3', '--root', fixture.root, '--suite', 'unit', '--hops', '--format', 'json'];
    const reach = await covering(parseCoveringArgs(readFlags(args, 'covering', flagsFor('covering'), synopsisFor('covering'))));
    expect(reach.files?.map(({ file, hops }) => [file, hops])).toEqual([[NEAR, 1], [FAR, 2]]);

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).not.toHaveProperty('farther');
    expect(zero).toMatchObject({ cases: 1, reachUnknown: true });
  });

  it('leaves locality unknown when a later partial run records coverage without its cases', async () => {
    const fixture = await recorded();
    recordStories(fixture);
    await fixture.rerunNearWithoutStory(false, false);

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).not.toHaveProperty('farther');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, reachUnknown: true });
  });

  it('keeps the previous run’s case and story pairing after a checks-only write', async () => {
    const fixture = await recorded();
    recordStories(fixture);
    await recordChecks({ root: fixture.root, suite: 'unit' }, { complete: true, scope: { projects: [] }, cases: [] });

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1, farther: { file: NEAR, hops: 1, line: 2 } });
  });

  it('counts a fully taped stopped story without treating it as complete locality evidence', async () => {
    const fixture = await recorded();
    recordStories(fixture, 'stopped');

    const got = await grow(fixture.root, '--file', TOTAL, '--function', 'total', '--format', 'json');
    expect(got.err).toBe('');
    expect(got.code).toBe(0);
    const value = JSON.parse(got.out).values[0];
    expect(value).not.toHaveProperty('incomplete');
    expect(value.params.find(({ name }: { name: string }) => name === 'cart.fee').handed).toMatchObject([
      { class: '0', cases: 1, nearest: { file: FAR, hops: 2 }, reachUnknown: true },
      { class: 'num', cases: 1 },
    ]);
  });

  it('chooses by file for an equal number of hops, independently of story order', async () => {
    const fixture = await recorded({ tie: true });
    recordStories(fixture);
    const first = await handed(fixture.root);
    expect(first?.find((kind) => kind.class === '0')).toMatchObject({ cases: 2, nearest: { file: FAR, hops: 2 } });
    told.entries.reverse();
    expect(await handed(fixture.root)).toEqual(first);
  });

  it('keeps the guard evidence from named cases when the region also ran during module load', async () => {
    const fixture = await recorded({ loaded: true });
    recordStories(fixture);
    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, farther: { file: NEAR, hops: 1, line: 2 } });
  });

  it('reports absent nearer guard coverage when both handed values would take the same outcome', async () => {
    const fixture = await recorded({ skipGuard: true, guard: 'cart.fee < 10' });
    recordStories(fixture);

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, noNearer: 4 });
    expect(zero).not.toHaveProperty('farther');
    const { out } = await grow(fixture.root, '--file', TOTAL, '--function', 'total');
    expect(out).toContain('no nearer recorded file covers guard line 4');
  });

  it('requires different outcomes to name a nearer guard file that did enter the guard', async () => {
    const fixture = await recorded({ guard: 'cart.fee < 10' });
    recordStories(fixture);

    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 } });
    expect(zero).not.toHaveProperty('farther');
    expect(zero).not.toHaveProperty('noNearer');
    expect(zero).not.toHaveProperty('reachUnknown');
  });

  it.each([
    ['length', 'fee.length === 1', String.raw`\n`],
    ['contents', String.raw`fee === '\r'`, String.raw`\r`],
  ] as const)('leaves locality unknown for an ambiguous string spelling at a guard on %s', async (_subject, guard, fee) => {
    const fixture = await recorded({ guard, fees: ['', fee], branchTaken: false });
    recordStories(fixture);

    const values = await handed(fixture.root, 'fee');
    expect(values).toMatchObject([
      { class: "''", cases: 1, nearest: { file: NEAR, hops: 1 } },
      { class: 'str', cases: 1, nearest: { file: FAR, hops: 2 }, reachUnknown: true },
    ]);
    expect(values?.find(({ class: kind }) => kind === 'str')).not.toHaveProperty('farther');
  });

  it('answers from a later decisive guard after an ambiguous string comparison', async () => {
    const fixture = await recorded({
      guard: 'fee.length === 1', fees: ['', String.raw`\n`], branchTaken: false, truthinessAfter: true,
    });
    recordStories(fixture);

    const str = (await handed(fixture.root, 'fee'))?.find(({ class: kind }) => kind === 'str');
    expect(str).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, farther: { file: NEAR, hops: 1, line: 5 } });
    expect(str).not.toHaveProperty('reachUnknown');
  });

  it('keeps known truthiness for an ambiguous string spelling', async () => {
    const fixture = await recorded({ guard: 'fee', fees: ['', String.raw`\n`] });
    recordStories(fixture);

    expect((await handed(fixture.root, 'fee'))?.find(({ class: kind }) => kind === 'str'))
      .toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, farther: { file: NEAR, hops: 1, line: 2 } });
  });

  it('says no nearer file covers the guard line when the nearest function test skips it', async () => {
    const fixture = await recorded({ skipGuard: true });
    recordStories(fixture);
    const zero = (await handed(fixture.root))?.find((kind) => kind.class === '0');
    expect(zero).toMatchObject({ cases: 1, nearest: { file: FAR, hops: 2 }, noNearer: 4 });
    expect(zero).not.toHaveProperty('farther');
  });
});
