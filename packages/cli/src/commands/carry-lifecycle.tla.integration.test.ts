/// <depends path="../../../sense/src/test-selection/vitest.ts" />
/// <depends path="../bin.ts" />
/// <depends path="../../../sense/src/test-selection/suite-selection.ts" />
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { caseSectionsAt } from '@variance-authority/sense/cases';
import { decodeExecutionIndex } from '@variance-authority/sense/execution';
import { kept, lastRunsOf, testPlaces } from '@variance-authority/sense/suites';
import { readCommitRuns } from '@variance-authority/sense/commit-runs';
import { readOwnLayer, testCoverageFile } from '@variance-authority/sense/record-location';
import { beforeAll, expect, vi } from 'vitest';
import { distinct, replaysTogether } from '../../../../tools/tla-replay.js';
import lifecycle from './__fixtures__/carry-top-up-lifecycle.cases.json' with { type: 'json' };
import queueCarry from './__fixtures__/queue-carry.cases.json' with { type: 'json' };
import { handBase, receiveBase } from './carry-handed.js';
import { keepPushed, takePushed } from './carry-pushed.js';
import { landSuite } from './journeys-command.js';
import { GIT_SHARE, originAndCi, publishRaw } from './mainline-fixture.js';
import { git } from './milestone-pin.fixture.js';
import { selectSuite } from './select-command.js';
import { shardsOutput } from './shards-command.js';
import { suiteBase } from './suite-base.js';

/**
 * @spec TLA+ ../../../../tools/tla-test-plans/evidence/TopUpLifecycle.tla
 * @spec TLA+ ../../../../tools/tla-test-plans/evidence/QueueCarry.tla
 */

const repository = resolve(import.meta.dirname, '../../../..');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const cli = resolve(repository, 'packages/cli/dist/bin.js');
const run = promisify(execFile);
const SUITE = { suite: 'unit' } as const;
const ENV = { env: {}, instrumentation: INSTRUMENTATION_ID };
const A = 'test/alpha.test.ts';
const B = 'test/beta.test.ts';
const MAIN = 'test/main.test.ts';
const FILES = [A, B, MAIN];
const modelNames = new Map([[A, 'A'], [B, 'B'], ['beta first', 'B1'], ['beta second', 'B2']]);
const inModel = (names: Iterable<string>): ReadonlySet<string> => distinct([...names].map((name) => modelNames.get(name) ?? name));
type Handoff = { readonly reading: string; readonly since?: string; readonly ranAt?: string };
const mainAlpha = 'export function alpha() { return 0; }\n';
const changedAlpha = 'export function alpha() { return 1; }\n';
const betaSource = (value: number) =>
  `import { betaMainline } from './beta-mainline';\nexport function beta() { return ${value} + betaMainline(); }\n`;
const betaMainlineSource = (value: number) => `export function betaMainline() { return ${value}; }\n`;
const betaCases = `import { beta } from '../src/beta';
it('beta first', () => expect(beta()).toBeGreaterThanOrEqual(0));
it('beta second', () => expect(beta()).toBeGreaterThanOrEqual(0));
`;

async function commit(root: string, message: string): Promise<string> {
  await git(root, 'add', '-A');
  await git(root, 'commit', '--quiet', '--allow-empty', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}

function casesIn(file: string, test: string) {
  const { index } = caseSectionsAt(file, ['index']);
  expect(index, 'the runner wrote a case index').toBeDefined();
  return decodeExecutionIndex(index!).tests.filter((row) => row.file === test);
}

const names = (file: string, test: string): string[] => casesIn(file, test).map((row) => row.name).sort();

/**
 * The one history both models describe: the queue model its partial fold, the top-up model its third push.
 * It runs before either replay, so the record holds what it entered for both.
 */
let history: Awaited<ReturnType<typeof liveThrough>>;
beforeAll(async () => {
  history = await liveThrough();
}, 120_000);

const answersFor = <Answers>(scenario: string, byScenario: Readonly<Record<string, Answers>>): Answers => {
  const answers = byScenario[scenario];
  if (answers === undefined) throw new Error(`The history has no moment for the exported scenario ${scenario}`);
  return answers;
};

replaysTogether('keeps observations through two top-ups and a rebase that removes an earlier edit', lifecycle, (questions) =>
  questions.map(({ scenario }) => answersFor(scenario, history.thirdPush)));

replaysTogether('lands what a partial shard ran, and only that', queueCarry, (questions) =>
  questions.map(({ scenario }) => answersFor(scenario, history.partialFold)));

async function liveThrough() {
  const dir = await mkdtemp(join(tmpdir(), 'variance-carry-lifecycle-'));
  const config = join(dir, 'vitest.config.mjs');
  const useCache = (name: string) => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(dir, name));
  const select = { from: 0, to: Number.MAX_SAFE_INTEGER } as const;
  const {
    VARIANCE_AUTHORITY_SINCE: _since, VARIANCE_AUTHORITY_READING: _reading,
    VARIANCE_AUTHORITY_RAN_AT: _ranAt, VARIANCE_AUTHORITY_AT_DISTANCE: _distance,
    VARIANCE_AUTHORITY_COVERAGE: _coverage, VARIANCE_AUTHORITY_GRAIN: _grain,
    VARIANCE_AUTHORITY_PLACE_AT_DISTANCE: _placing, VARIANCE_AUTHORITY_BUDGET: _budget,
    ...childEnv
  } = process.env;

  async function record(root: string, cache: string, handed?: Handoff, only?: string, file?: string) {
    useCache(cache);
    const { stderr } = await run(process.execPath, [
      vitest, 'run', '--config', config, '--maxWorkers', '1',
      ...(handed === undefined ? [] : ['--shard', '1/1']),
      ...(only === undefined ? [] : ['-t', only]),
      ...(file === undefined ? [] : [file]),
    ], {
      cwd: root,
      env: {
        ...childEnv, VARIANCE_AUTHORITY_CACHE: process.env['VARIANCE_AUTHORITY_CACHE'],
        ...(handed === undefined ? {} : {
          VARIANCE_AUTHORITY_SINCE: handed.since ?? '', VARIANCE_AUTHORITY_RAN_AT: handed.ranAt,
          VARIANCE_AUTHORITY_READING: handed.reading, VARIANCE_AUTHORITY_AT_DISTANCE: '0-',
        }),
      },
    });
    if (handed?.ranAt !== undefined) expect(stderr).toMatch(/shard 1\/1 by the times recorded .*1 of 1 file,/u);
    return testCoverageFile(root, SUITE);
  }

  try {
    await symlink(join(repository, 'node_modules'), join(dir, 'node_modules'), 'dir');
    await writeFile(config, "import { withTestSelection } from '@variance-authority/sense/vitest';\nexport default withTestSelection({ test: { globals: true } }, { suite: 'unit' });\n");
    const { ci: main, origin } = await originAndCi(dir);
    await mkdir(join(main, 'test'));
    await mkdir(join(main, 'src'));
    await writeFile(join(main, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share: GIT_SHARE }));
    await writeFile(join(main, 'src/alpha.ts'), mainAlpha);
    await writeFile(join(main, 'src/beta.ts'), betaSource(0));
    await writeFile(join(main, 'src/beta-mainline.ts'), betaMainlineSource(0));
    await writeFile(join(main, A), `import { alpha } from '../src/alpha';
it('alpha observed', () => expect(alpha()).toBeGreaterThanOrEqual(0));
it('alpha sibling', () => expect(alpha()).toBeGreaterThanOrEqual(0));
`);
    await writeFile(join(main, B), betaCases);
    await writeFile(join(main, 'src/main.ts'), 'export function main() { return 0; }\n');
    await writeFile(join(main, MAIN), "import { main } from '../src/main';\nit('main observed', () => expect(main()).toBeGreaterThanOrEqual(0));\n");
    await git(main, 'remote', 'add', 'origin', origin);
    const first = await commit(main, 'main one');

    async function publish(at: string) {
      await git(main, 'push', '--quiet', 'origin', 'main');
      await record(main, 'main-cache');
      await publishRaw(dir, main, at, { withRuns: true, share: 'git' });
    }
    await publish(first);

    const branch = join(dir, 'branch');
    await git(dir, 'clone', '--quiet', origin, branch);
    await git(branch, 'checkout', '--quiet', '-b', 'pr');
    await writeFile(join(branch, 'src/alpha.ts'), changedAlpha);
    await commit(branch, 'push one');
    await git(branch, 'push', '--quiet', 'origin', 'pr');

    async function mergePush(name: string) {
      const root = join(dir, name);
      await git(dir, 'clone', '--quiet', origin, root);
      await git(root, 'merge', '--quiet', '--no-ff', '--no-edit', 'origin/pr');
      useCache(name + '-cache');
      await updateSourceIndex(root);
      return root;
    }

    async function shardAndFold(root: string, name: string, selected: readonly string[], carried?: string, only?: string) {
      const cache = name + '-cache';
      useCache(cache);
      const hand = join(dir, name + '-base');
      const reading = join(dir, name + '-reading.json');
      await handBase(root, hand, { env: {} });
      if (carried !== undefined) expect((await takePushed(root, carried, ENV)).taken).toEqual(['unit']);
      const selection = { root, ...SUITE, atDistance: select };
      let handed: Handoff = { reading };
      if (carried === undefined) {
        await selectSuite({ ...selection, hand: reading });
      } else {
        const since = await git(root, 'rev-parse', 'HEAD^1');
        const ranAt = await git(root, 'rev-parse', 'HEAD^2');
        handed = { reading, since, ranAt };
        const placement = await shardsOutput({ cwd: root, ...SUITE, since, ranAt, atDistance: select, hand: reading, max: 1, format: 'json' });
        expect(JSON.parse(placement)).toMatchObject({ matrix: ['1/1'] });
      }
      const answer = await selectSuite({ ...selection, ...handed });
      expect(kept(answer, FILES)).toEqual(selected);

      useCache(name + '-shard-cache');
      await receiveBase(root, hand);
      if (carried !== undefined) expect((await takePushed(root, carried, { ...ENV, asBase: true })).taken).toEqual(['unit']);
      const recorded = await record(root, name + '-shard-cache', handed, only);
      expect(answer.read).toMatch(/^sha256:/u);
      const { base } = caseSectionsAt(recorded, ['base']);
      expect(new TextDecoder().decode(base).startsWith(answer.read!)).toBe(true);

      useCache(cache);
      await landSuite(root, [recorded], 'unit');
      return { file: testCoverageFile(root, SUITE), shard: recorded };
    }

    const one = await mergePush('one');
    const oneAt = await git(one, 'rev-parse', 'HEAD');
    const firstFold = await shardAndFold(one, 'one', [A]);
    expect(names(firstFold.file, A)).toEqual(['alpha observed', 'alpha sibling']);
    expect((await readOwnLayer(firstFold.file))?.ran).toMatchObject([{ commit: oneAt, files: [A] }]);
    const firstCarry = join(dir, 'first-carry');
    expect((await keepPushed(one, firstCarry, 'origin/main')).bundled).toContain(oneAt);

    await writeFile(join(main, 'src/main.ts'), 'export function main() { return 1; }\n');
    await writeFile(join(main, 'src/beta-mainline.ts'), betaMainlineSource(1));
    const second = await commit(main, 'main two');
    await publish(second);
    await writeFile(join(branch, 'src/beta.ts'), betaSource(1));
    await commit(branch, 'push two');
    await git(branch, 'push', '--quiet', 'origin', 'pr');
    const two = await mergePush('two');
    const twoAt = await git(two, 'rev-parse', 'HEAD');
    const secondFold = await shardAndFold(two, 'two', [B], firstCarry, 'beta first');
    const ranOnSecondPush = inModel(names(secondFold.shard, B));
    const foldedBeta = casesIn(secondFold.file, B);
    const landing = (await readCommitRuns(secondFold.file))?.landings.find((one) => one.partly?.includes(B));
    expect(landing).toMatchObject({ partly: [B], cases: { [B]: expect.any(Array) } });
    const landedIds = landing!.cases![B]!;
    expect(foldedBeta.map((row) => row.id)).toEqual(expect.arrayContaining([...landedIds]));
    const partialFold = {
      admitted: inModel(foldedBeta.map((row) => row.name)),
      ran: ranOnSecondPush,
      landed: inModel(foldedBeta.filter((row) => landedIds.includes(row.id)).map((row) => row.name)),
    };
    expect(names(secondFold.file, A)).toEqual(['alpha observed', 'alpha sibling']);
    const secondCarry = join(dir, 'second-carry');
    expect((await keepPushed(two, secondCarry, 'origin/main')).bundled).toContain(twoAt);

    const early = await mergePush('early');
    const earlyCarry = join(dir, 'early-carry');
    await cp(secondCarry, earlyCarry, { recursive: true });
    expect((await takePushed(early, earlyCarry, ENV)).taken).toEqual(['unit']);
    await writeFile(join(early, 'src/alpha.ts'), mainAlpha);
    const localAt = await commit(early, 'local reversion of alpha');
    const local = await record(early, 'early-cache', undefined, 'alpha observed', A);
    expect((await readCommitRuns(local))?.landings).toContainEqual(expect.objectContaining({ partly: [A] }));
    expect((await readOwnLayer(local))?.ran).toContainEqual(expect.objectContaining({
      commit: localAt, files: [A], carriedFrom: [oneAt],
    }));

    await writeFile(join(main, 'src/main.ts'), 'export function main() { return 2; }\n');
    const third = await commit(main, 'main three');
    await publish(third);
    const commits = new Map([[second, 'M2'], [third, 'M3'], [oneAt, 'P1'], [twoAt, 'P2']]);
    const pushNamed = (...at: (string | undefined)[]) => at.map((one) => commits.get(one ?? '') ?? `unnamed ${one}`).join(' and ');
    async function standingAt(root: string, partialAlpha?: string) {
      const file = testCoverageFile(root, SUITE);
      const runs = await readCommitRuns(file);
      const { places } = testPlaces({ commit: runs?.commit, runs, tests: FILES });
      expect(runs?.over).toBe(places.get(MAIN)?.commit);
      const caseCommits = (test: string) => Object.fromEntries(lastRunsOf(places.get(test)!, test, casesIn(file, test))
        .flatMap((one) => (one.cases ?? []).map((name) => [name, one.runs.map((run) => run.commit)])));
      const beta = caseCommits(B);
      if (partialAlpha !== undefined) {
        expect(caseCommits(A)).toEqual({ 'alpha observed': [partialAlpha], 'alpha sibling': [places.get(A)?.commit] });
      }
      const chosen = await selectSuite({ root, ...SUITE, atDistance: select });
      const files = kept(chosen, FILES);
      const { stdout } = await run(process.execPath, [cli, 'select', '--suite', 'unit', '--at-distance', '0-', '--format', 'plain'], {
        cwd: root, env: { ...childEnv, VARIANCE_AUTHORITY_CACHE: process.env['VARIANCE_AUTHORITY_CACHE'] },
      });
      expect(stdout.trim().split('\n').filter(Boolean).sort()).toEqual(FILES.filter((test) => !files.includes(test)).sort());
      return {
        observedAtThirdPush: {
          A: pushNamed(places.get(A)?.commit),
          B1: pushNamed(...(beta['beta first'] ?? [undefined])),
          B2: pushNamed(...(beta['beta second'] ?? [undefined])),
          main: pushNamed(places.get(MAIN)?.commit),
        },
        ranOnSecondPush,
        selectedFiles: inModel(files),
      };
    }

    await git(early, 'fetch', '--quiet', 'origin', 'main');
    await git(early, 'merge', '--quiet', '--no-edit', 'origin/main');
    useCache('early-cache');
    const base = await suiteBase(early, { env: {}, fetch: 'always' });
    expect(base).toMatchObject({ repin: { repinned: true, to: third, kept: expect.arrayContaining([A, B]) } });
    await updateSourceIndex(early);
    const ordinary = await standingAt(early, localAt);

    await git(branch, 'fetch', '--quiet', 'origin', 'main');
    await git(branch, 'checkout', '--quiet', '--detach', 'origin/main');
    await writeFile(join(branch, 'src/beta.ts'), betaSource(1));
    await commit(branch, 'push three removes the first PR edit');
    await git(branch, 'push', '--quiet', '--force-with-lease', 'origin', 'HEAD:pr');

    const three = await mergePush('three');
    expect((await takePushed(three, secondCarry, ENV)).rebased?.get('unit')).toMatchObject({ to: third, kept: [A, B] });
    const rebased = await standingAt(three);
    return { partialFold: { 'one case of an admitted file': partialFold }, thirdPush: { 'after ordinary repin': ordinary, 'after rebase': rebased } };
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
}
