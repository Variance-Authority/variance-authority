import { cp, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, onTestFinished, vi } from 'vitest';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { takeReadFor } from '../../../sense/src/test-selection/record-base.js';
import sharded from '../../test/fixtures/sharded/vitest.config.js';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/shard-selection.cases.json' with { type: 'json' };
import { handBase, receiveBase } from './carry-handed.js';
import { indexOutput } from './index-command.js';
import { git, GIT_SHARE, originAndCi, publishRaw } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { CALLER, FAR, FILES, GHOST, IDLE, MID, moduleOf, NEAR, snapshot, WHOLE, WIDGET } from './select-leg-record.fixture.js';
import { shardsOutput } from './shards-command.js';
import { suiteTimes } from './suite-times.js';

vi.mock('ci-info', () => ({ isCI: false }));

const FRESH = 'test/fresh.test.ts';
const COLLECTED = [...WHOLE, FRESH].sort();
const CHECKOUT = {
  ...FILES,
  [FRESH]: "import { caller } from '../src/caller';\ncaller();\n",
  '.gitignore': 'node_modules\n',
  'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share: GIT_SHARE }),
};
const LEGS = { near: '0-2', far: '3-' } as const;
const legs = ['near', 'far'] as const;

type Book = 'plan' | 'moved' | 'none';
const MS: Readonly<Record<Exclude<Book, 'none'>, Readonly<Record<string, number>>>> = {
  plan: { [MID]: 9000, [GHOST]: 600, [FAR]: 400, [NEAR]: 100, [IDLE]: 100 },
  moved: { [NEAR]: 9000, [GHOST]: 600, [FAR]: 400, [MID]: 100, [IDLE]: 100 },
};

/** The record the plan reads, the one the mainline holds once the shards start, and whether shard 2 is given the plan's. */
const lines: Readonly<Record<string, { readonly plan: Book; readonly starting: Book; readonly given: boolean }>> = {
  healthy: { plan: 'plan', starting: 'plan', given: true },
  'git-unread': { plan: 'plan', starting: 'plan', given: true },
  unhanded: { plan: 'plan', starting: 'plan', given: true },
  'base-received': { plan: 'plan', starting: 'moved', given: true },
  'base-moved': { plan: 'plan', starting: 'moved', given: false },
  'record-missing': { plan: 'plan', starting: 'none', given: false },
  'nothing-recorded': { plan: 'none', starting: 'none', given: true },
  'record-appeared': { plan: 'none', starting: 'plan', given: false },
  'record-landed': { plan: 'plan', starting: 'plan', given: true },
  'record-landed-alone': { plan: 'plan', starting: 'plan', given: false },
  'record-read-alone': { plan: 'plan', starting: 'plan', given: false },
};

type Sequencer = new (ctx: unknown) => { shard(files: readonly { moduleId: string }[]): Promise<{ moduleId: string }[]> };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/ShardSelection.tla */
replays('places each selected file in the start it belongs to, or stops: $scenario, $count shards', cases, async ({ scenario, count }) => {
  const home = await realpath(await mkdtemp(join(tmpdir(), 'variance-shard-selection-')));
  onTestFinished(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(home, { recursive: true, force: true });
  });
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const line = lines[scenario]!;
  const at = (machine: string) => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, `${machine}-cache`));

  const { origin, ci } = await originAndCi(home);
  for (const [file, text] of Object.entries(CHECKOUT)) {
    await mkdir(dirname(join(ci, file)), { recursive: true });
    await writeFile(join(ci, file), text);
  }
  await git(ci, 'add', '-A');
  await git(ci, 'commit', '--quiet', '-m', 'first');
  await git(ci, 'remote', 'add', 'origin', origin);
  await git(ci, 'push', '--quiet', 'origin', 'main');
  const commit = await git(ci, 'rev-parse', 'HEAD');
  const before = join(home, 'before.git');
  await cp(origin, before, { recursive: true });

  /** The mainline's record becomes `book`. */
  const publish = async (book: Book) => {
    await rm(origin, { recursive: true, force: true });
    await cp(before, origin, { recursive: true });
    if (book === 'none') return;
    at('ci');
    const recorded = snapshot(commit);
    await writeTestCoverage(testCoverageFile(ci, { suite: 'unit' }), {
      ...recorded,
      tests: recorded.tests.map((test) => ({ ...test, duration: MS[book][test.file]! })),
    });
    await publishRaw(home, ci, commit, { share: 'git' });
  };
  /** A job's own clone with the change in it, reading from a cache of its own. */
  const machine = async (name: string) => {
    const root = join(home, name);
    await git(home, 'clone', '--quiet', origin, root);
    await writeFile(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    const cli = join(root, 'node_modules/@variance-authority/cli');
    await mkdir(cli, { recursive: true });
    await writeFile(join(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
    await writeFile(join(cli, 'index.js'), 'export const { selectSuite, suiteTimes } = globalThis.__shardSelectionCli;\n');
    at(name);
    return root;
  };
  Object.assign(globalThis, { __shardSelectionCli: { selectSuite, suiteTimes } });

  await publish(line.plan);
  const plan = await machine('plan');
  const base = join(home, 'base');
  const reading = join(home, 'reading.json');
  await handBase(plan, base, { env: {} });
  await indexOutput({ cwd: plan });
  await shardsOutput({ cwd: plan, suite: 'unit', since: commit, atDistance: { from: 0, to: Number.MAX_SAFE_INTEGER }, hand: reading, unrecorded: 1, format: 'json' });
  if (line.starting !== line.plan) await publish(line.starting);

  const start = async (root: string, index: number, leg: (typeof legs)[number]) => {
    // `yarn test:loop` sets both for the run this replay may be part of; a shard in CI has neither.
    vi.stubEnv('VARIANCE_AUTHORITY_LOCAL', undefined);
    vi.stubEnv('VARIANCE_AUTHORITY_BUDGET', undefined);
    vi.stubEnv('VARIANCE_AUTHORITY_AT_DISTANCE', LEGS[leg]);
    const config = sharded(root);
    const Selecting = config.test!.sequence!.sequencer as unknown as Sequencer;
    const files = COLLECTED.map((file) => ({ moduleId: join(root, file) }));
    try {
      const taken = await new Selecting({ config: { shard: { index, count } }, state: { getPaths: () => files.map(({ moduleId }) => moduleId) } }).shard(files);
      return taken.map(({ moduleId }) => moduleId.slice(join(root, 'test/').length).replace('.test.ts', ''));
    } catch (error) {
      expect((error as Error).message).toMatch(scenario === 'unhanded' ? /VARIANCE_AUTHORITY_READING names no reading/u : /must read the same record/u);
      return 'stops' as const;
    } finally {
      // A start is a process of its own, and what it noted ends with it.
      takeReadFor(testCoverageFile(root, { suite: 'unit' }));
    }
  };

  /** What shard 2's first start leaves at its record when it records: the two files it ran. */
  const land = async (root: string) => {
    const recorded = snapshot(commit);
    const ran = recorded.tests.find(({ file }) => file === NEAR)!;
    await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), {
      ...recorded,
      tests: [{ ...ran, file: FRESH, duration: 600 }, { ...ran, duration: 100 }],
      modules: [moduleOf('src/widget.ts', WIDGET, 3, [FRESH, NEAR], 'widget'), moduleOf('src/caller.ts', CALLER, 2, [FRESH])],
    });
  };

  const shards = [];
  for (let index = 1; index <= count; index += 1) {
    const root = await machine(`shard-${index}`);
    if (index === 1 || line.given) await receiveBase(root, base);
    vi.stubEnv('VARIANCE_AUTHORITY_SINCE', commit);
    vi.stubEnv('VARIANCE_AUTHORITY_PLACE_AT_DISTANCE', '0-');
    vi.stubEnv('VARIANCE_AUTHORITY_READING', scenario === 'unhanded' ? undefined : reading);
    if (index > 1 && (scenario === 'git-unread' || scenario === 'unhanded')) vi.stubEnv('GIT_OBJECT_DIRECTORY', join(home, 'no-objects'));
    const near = await start(root, index, 'near');
    if (index > 1 && scenario.startsWith('record-landed')) await land(root);
    const far = await start(root, index, 'far');
    vi.unstubAllEnvs();
    const took = (files: typeof near) => distinct(files === 'stops' ? [] : files);
    shards.push({ near: took(near), far: took(far), stops: distinct(legs.filter((leg) => (leg === 'near' ? near : far) === 'stops')) });
  }
  return { shards };
}, 60_000);
