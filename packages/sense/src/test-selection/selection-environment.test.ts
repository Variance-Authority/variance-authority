import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { runNodeTest } from './node-test.js';
import { takeReadFor } from './record-base.js';
import { writeFetchedMainline } from './mainline-layer.js';
import { askedSelection, landingTimes, orderingTimes, selectionFrom, timesFrom } from './selection-environment.js';
import type { SequencerClass } from './vitest-sequencer.js';
import { withTestSelection } from './vitest.js';

// The handoff test admits no node:test files, so there is no worker recording to fold.
vi.mock('./runner.js', () => ({ startRecording: () => ({ finish: async () => {} }) }));

/** The cli this checkout builds, linked into a scratch checkout as an install would. */
const CLI = fileURLToPath(new URL('../../../cli', import.meta.url));

describe('the selection the environment asks for', () => {
  it('passes no collected files to a selection the caller supplied', async () => {
    const selection = { skip: new Set<string>(), notes: [], read: 'sha256:handed' };
    const handed = vi.fn(async () => selection);
    const landing = '/handed-selection/coverage.bin';
    const ask = askedSelection(handed, () => landing, { root: '/checkout', sharded: () => false }, {
      VARIANCE_AUTHORITY_SINCE: '',
      VARIANCE_AUTHORITY_BUDGET: '15',
    })!;

    const received = await ask(['test/collected.test.ts']);
    const read = takeReadFor(landing);
    expect(received).toBe(selection);
    expect(handed.mock.calls).toEqual([[]]);
    expect(read).toBe(selection.read);
  });

  it('is absent without VARIANCE_AUTHORITY_SINCE, so every file runs', () => {
    expect(selectionFrom({}, { root: '/checkout' }, () => {})).toBeUndefined();
  });

  it('says once that a distance without a base selects nothing', () => {
    const lines: string[] = [];
    const say = (line: string) => lines.push(line);

    expect(selectionFrom({ VARIANCE_AUTHORITY_AT_DISTANCE: '0-2' }, { root: '/checkout' }, say)).toBeUndefined();
    selectionFrom({ VARIANCE_AUTHORITY_AT_DISTANCE: '0-2' }, { root: '/checkout' }, say);

    expect(lines).toEqual([
      'variance-authority: VARIANCE_AUTHORITY_AT_DISTANCE is read beside VARIANCE_AUTHORITY_SINCE, which is not set, so every file runs',
    ]);
  });

  it('refuses a distance that is not a range of hop counts', () => {
    expect(() => selectionFrom(
      { VARIANCE_AUTHORITY_SINCE: 'main', VARIANCE_AUTHORITY_AT_DISTANCE: 'near' },
      { root: '/checkout' },
      () => {},
    )).toThrow('VARIANCE_AUTHORITY_AT_DISTANCE=near is not a range of hop counts');
  });

  it('refuses a grain that is neither the file nor the case', () => {
    expect(() => selectionFrom(
      { VARIANCE_AUTHORITY_SINCE: 'main', VARIANCE_AUTHORITY_GRAIN: 'test' },
      { root: '/checkout' },
      () => {},
    )).toThrow('VARIANCE_AUTHORITY_GRAIN=test is not a grain');
  });

  it('asks the cli for the cases when the grain is the case, and for files otherwise', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-grain-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify(request.grain ?? null)] }; }');
      const asked = async (env: NodeJS.ProcessEnv) => (await selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', ...env }, { root }, () => {})!()).notes;

      expect(await asked({ VARIANCE_AUTHORITY_GRAIN: 'case' })).toEqual(['"case"']);
      expect(await asked({ VARIANCE_AUTHORITY_GRAIN: 'file' })).toEqual(['null']);
      expect(await asked({})).toEqual(['null']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('hands the daemon-backed selector the agent-supplied patch and its base', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-agent-diff-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify({ patch: request.diff, base: request.since, verify: request.verifyDiff })] }; } selectSuite.acceptsAgentDiff = true;');
      const patch = resolve(tmpdir(), 'complete-edit.patch');
      const base = 'a'.repeat(40);
      const ask = selectionFrom({ VARIANCE_AUTHORITY_SINCE: base, VARIANCE_AUTHORITY_DIFF: patch }, { root }, () => {})!;

      expect((await ask()).notes).toEqual([JSON.stringify({ patch, base, verify: 'agent' })]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runs every file when an older cli cannot select from an agent patch', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-older-cli-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export function selectSuite() { throw new Error("old selection scanned git"); }');
      const ask = selectionFrom({ VARIANCE_AUTHORITY_SINCE: 'a'.repeat(40), VARIANCE_AUTHORITY_DIFF: '/patch' }, { root }, () => {})!;

      expect(await ask()).toMatchObject({ skip: new Set(), declined: expect.stringContaining('CLI') });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('asks the cli to cut the selection to VARIANCE_AUTHORITY_BUDGET seconds, and refuses what is not a positive number', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-budget-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify(request.budget ?? null), JSON.stringify(request.collected ?? null)] }; }');
      const asked = async (env: NodeJS.ProcessEnv, collected?: readonly string[]) =>
        (await selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', ...env }, { root }, () => {})!(collected)).notes;

      expect(await asked({ VARIANCE_AUTHORITY_BUDGET: '15' })).toEqual(['15', 'null']);
      expect(await asked({ VARIANCE_AUTHORITY_BUDGET: '15' }, [])).toEqual(['15', '[]']);
      expect(await asked({ VARIANCE_AUTHORITY_BUDGET: '15' }, ['test/added.test.ts'])).toEqual(['15', '["test/added.test.ts"]']);
      expect(await asked({ VARIANCE_AUTHORITY_BUDGET: '' }, ['test/added.test.ts'])).toEqual(['null', 'null']);
      expect(await asked({})).toEqual(['null', 'null']);
      for (const value of ['soon', '0', '-5']) {
        expect(() => selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_BUDGET: value }, { root }, () => {}))
          .toThrow(`VARIANCE_AUTHORITY_BUDGET=${value} is not a number of seconds above 0`);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('asks the cli to narrow by the tested commit beside a base, and refuses one without a base', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-tested-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify(request.ranAt ?? null)] }; }');
      const asked = async (env: NodeJS.ProcessEnv) => (await selectionFrom({ VARIANCE_AUTHORITY_SINCE: 'main', ...env }, { root }, () => {})!()).notes;

      expect(await asked({ VARIANCE_AUTHORITY_RAN_AT: 'abc123' })).toEqual(['"abc123"']);
      expect(await asked({})).toEqual(['null']);
      expect(() => selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_RAN_AT: 'abc123' }, { root }, () => {}))
        .toThrow('VARIANCE_AUTHORITY_RAN_AT=abc123 names the pull request a merge queue merged onto VARIANCE_AUTHORITY_SINCE, which is empty');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('tells the cli the leg was read from the environment, so its notes name the variable', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-leg-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify(request.atDistance)] }; }');
      const env = { VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_AT_DISTANCE: '0-1' };

      expect((await selectionFrom(env, { root }, () => {})!()).notes).toEqual(['{"from":0,"to":1,"by":"environment"}']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('hands the cli the reading the plan of the run made, and none when the variable is empty', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-reading-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify(request.reading ?? null)] }; }');
      const asked = async (env: NodeJS.ProcessEnv) => (await selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', ...env }, { root }, () => {})!()).notes;

      expect(await asked({ VARIANCE_AUTHORITY_READING: '/tmp/readings/unit.json' })).toEqual(['"/tmp/readings/unit.json"']);
      expect(await asked({ VARIANCE_AUTHORITY_READING: '' })).toEqual(['null']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('asks the cli to place every wave the shard was told it runs, beside a distance only, and refuses a span that is not a range', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-placing-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function selectSuite(request) { return { notes: [JSON.stringify(request.placeAtDistance ?? null)] }; }');
      const asked = async (env: NodeJS.ProcessEnv) => (await selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', ...env }, { root }, () => {})!()).notes;

      expect(await asked({ VARIANCE_AUTHORITY_AT_DISTANCE: '3-', VARIANCE_AUTHORITY_PLACE_AT_DISTANCE: '0-' }))
        .toEqual([`{"from":0,"to":${Number.MAX_SAFE_INTEGER}}`]);
      expect(await asked({ VARIANCE_AUTHORITY_AT_DISTANCE: '0-2' })).toEqual(['null']);
      expect(await asked({ VARIANCE_AUTHORITY_PLACE_AT_DISTANCE: '0-' })).toEqual(['null']);
      expect(() => selectionFrom({ VARIANCE_AUTHORITY_SINCE: '', VARIANCE_AUTHORITY_PLACE_AT_DISTANCE: 'all' }, { root }, () => {}))
        .toThrow('VARIANCE_AUTHORITY_PLACE_AT_DISTANCE=all is not a range of hop counts');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('refuses by name where the checkout does not resolve the cli that reads it', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-environment-'));
    try {
      const selection = selectionFrom({ VARIANCE_AUTHORITY_SINCE: '' }, { root }, () => {});

      await expect(selection!()).rejects.toThrow(`@variance-authority/cli, which ${root} does not resolve`);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reads the selection from the checkout, and refuses where neither a record nor git can say what changed', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-environment-'));
    try {
      await mkdir(resolve(root, 'node_modules/@variance-authority'), { recursive: true });
      await symlink(CLI, resolve(root, 'node_modules/@variance-authority/cli'), 'dir');
      const selection = selectionFrom({ VARIANCE_AUTHORITY_SINCE: '' }, { root }, () => {});

      await expect(selection!()).rejects.toThrow(/^no execution journal at .* so there is nothing to select by/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('resolves the cli from the configuration\'s directory, where a package installed it as its own', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-selection-environment-'));
    try {
      const from = resolve(root, 'packages/app');
      await mkdir(resolve(from, 'node_modules/@variance-authority'), { recursive: true });
      await symlink(CLI, resolve(from, 'node_modules/@variance-authority/cli'), 'dir');
      const selection = selectionFrom({ VARIANCE_AUTHORITY_SINCE: '' }, { root, from }, () => {});

      await expect(selection!()).rejects.toThrow(/^no execution journal at .* so there is nothing to select by/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

class GivenOrder {
  async sort<T>(files: T[]): Promise<T[]> {
    return files;
  }
  async shard<T>(files: T[]): Promise<T[]> {
    return files;
  }
}

const runners = [
  ['node:test', async (root: string, files: readonly string[], coverageFile: string) => {
    await runNodeTest({ root, files, coverageFile });
  }],
  ['Vitest', async (root: string, files: readonly string[], coverageFile: string) => {
    const configured = withTestSelection({ root, test: { sequence: { sequencer: GivenOrder as never } } }, { record: false, coverageFile });
    const Sequencer = configured.test!.sequence!.sequencer as unknown as SequencerClass;
    await new Sequencer({ config: { root } }).sort(files.map((moduleId) => ({ moduleId })));
  }],
] as const;

it.each(runners)('hands the files %s collected to the budget before filtering', async (_runner, run) => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-runner-collection-'));
  const request = resolve(root, 'request.json');
  try {
    const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
    await mkdir(cli, { recursive: true });
    await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
    await writeFile(resolve(cli, 'index.js'), [
      "import { writeFile } from 'node:fs/promises';",
      'export async function selectSuite({ budget, collected }) {',
      `  await writeFile(${JSON.stringify(request)}, JSON.stringify({ budget, collected }));`,
      '  return { whole: new Set(), skip: new Set(), only: new Set(), notes: [] };',
      '}',
    ].join('\n'));
    vi.stubEnv('VARIANCE_AUTHORITY_SINCE', '');
    vi.stubEnv('VARIANCE_AUTHORITY_RAN_AT', undefined);
    vi.stubEnv('VARIANCE_AUTHORITY_BUDGET', '1');
    const collected = ['test/known.test.ts', 'test/another-name.ts'];

    await run(root, collected.map((file) => resolve(root, file)), resolve(root, 'coverage.bin'));

    expect(JSON.parse(await readFile(request, 'utf8'))).toEqual({ budget: 1, collected });
  } finally {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
});

// A shard handed a record lands its earlier wave over its own, which no other shard and not the plan has read.
it.each([
  ['the record it was handed, in a shard', { handed: true, sharded: true, beneath: true }],
  ['its own record, in a shard handed none', { handed: false, sharded: true, beneath: false }],
  ['its own record, in a run that is no shard', { handed: true, sharded: false, beneath: false }],
])('reads the selection and the times it places by from %s', async (_, { handed, sharded, beneath }) => {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-shard-reads-'));
  try {
    const cache = resolve(root, 'cache');
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
    if (handed) await writeFetchedMainline(cache, 'unit', { mainline: 'main', commit: 'a'.repeat(40), fetched: new Date().toISOString(), handed: true });
    const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
    await mkdir(cli, { recursive: true });
    await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
    await writeFile(resolve(cli, 'index.js'), [
      'export async function selectSuite({ beneath }) { return { skip: new Set(), notes: [String(beneath ?? false)] }; }',
      'export async function suiteTimes({ beneath }) { return { unread: String(beneath ?? false) }; }',
    ].join('\n'));
    const landing = resolve(cache, 'suites', 'unit', 'coverage.bin');
    let shard = false;
    const request = { root, suite: 'unit', sharded: () => shard };
    const selection = askedSelection(undefined, () => landing, request, { VARIANCE_AUTHORITY_SINCE: '' })!;
    const times = landingTimes(landing, { ...request, byFile: false });
    // A runner says whether it is a shard after its configuration loads.
    shard = sharded;

    expect((await selection()).notes).toEqual([String(beneath)]);
    expect(await times()).toEqual({ unread: String(beneath) });
  } finally {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  }
});

describe('the times a run orders its files by', () => {
  it('leave the order to the runner, and fail nothing, when they cannot be read', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-ordering-broken-cli-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), "throw new Error('a broken install');");

      expect(await orderingTimes(resolve(root, 'coverage.va'), { root, byFile: false })()).toMatchObject({ unread: expect.stringContaining('a broken install') });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('are asked of what this machine holds, so ordering a run fetches nothing', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-ordering-held-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), 'export async function suiteTimes({ suite, fetch }) { return { unread: JSON.stringify({ suite, fetch }) }; }');

      expect(await orderingTimes(resolve(root, 'coverage.va'), { root, suite: 'unit', byFile: false })()).toEqual({ unread: '{"suite":"unit","fetch":"never"}' });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('the times a shard is placed by', () => {
  it('stop the run, naming why, when the installed cli throws as it loads', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-times-broken-cli-'));
    try {
      const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
      await mkdir(cli, { recursive: true });
      await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      await writeFile(resolve(cli, 'index.js'), "throw new Error('a broken install');");

      await expect(timesFrom({ root })()).rejects.toThrow(
        'variance-authority: the times this shard is placed by could not be read, and a shard placed without them may take files another shard takes: a broken install',
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
