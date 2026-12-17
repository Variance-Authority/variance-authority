import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findEntry, readLine } from '@variance-authority/core/share';
import { decodeMap, MAP_ENTRY } from '@variance-authority/report/map';
import { prepareCodeMap, updateSourceIndex } from '@variance-authority/sense';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import { lineCellOf, type Env } from '../share-lines.js';
import { collectedBoth, DISCOUNTS, git, PUSH, ranWhole, recordIn, reportAt, shareConfig } from './mainline-fixture.js';
import { describePublish, publishRun } from './share.js';
import { publishSuite } from './suite-share.js';
import { mappedWorkspace } from './view-map.fixture.js';

/** The code map as a publish puts it on the mainline's line, for a Tribunal to draw. */

let home: string;
let root: string;
const BRANCH: Env = { ...PUSH, GITHUB_REF_NAME: 'feat' };

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-map-share-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  root = await mappedWorkspace({
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share: shareConfig(home).share }),
  });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all([home, root].map((at) => rm(at, { recursive: true, force: true })));
});

/** The published map of mainline `main`, and the commit its entry names; undefined where the line holds none. */
async function onMainline() {
  const cell = await lineCellOf(shareConfig(home));
  if (cell === undefined || 'kind' in cell) throw new Error('the fixture configures a directory share');
  const line = { kind: 'mainline', name: 'main' } as const;
  const read = await readLine(cell, line);
  if ('kind' in read) return undefined;
  const held = findEntry(read.manifest, MAP_ENTRY);
  if ('kind' in held) return undefined;
  const bytes = await read.entry(held);
  return bytes instanceof Uint8Array ? { commit: held.commit, published: decodeMap(bytes) } : undefined;
}

/** `unit`, recorded whole at `HEAD`, published by the build `env` describes. */
async function suiteAt(env: Env) {
  const commit = await git(root, 'rev-parse', 'HEAD');
  await recordIn(root, commit, ['test/total.test.ts'], [DISCOUNTS]);
  await ranWhole(testCoverageFile(root, { suite: 'unit' }), commit);
  return publishSuite(root, 'unit', { env }, { collected: await collectedBoth(home) });
}

const commitAll = (message: string) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '--quiet', '--allow-empty', '-am', message], { cwd: root });

describe('the map a mainline build publishes', () => {
  it('rides a suite\'s record, with its commit and when that was committed', async () => {
    const done = await suiteAt(PUSH);

    expect(done).toMatchObject({ published: { written: ['suite-v1/unit', MAP_ENTRY] } });
    const held = await onMainline();
    expect(held?.commit).toBe(await git(root, 'rev-parse', 'HEAD'));
    expect(held?.published?.committed).toBe(await git(root, 'show', '-s', '--format=%cI', 'HEAD'));
    expect(held?.published?.map.packages.map((one) => one.package)).toEqual(expect.arrayContaining(['@t/app', '@t/core', '@t/kit', '@t/lone']));
  });

  it('rides a visual run\'s suite index too', async () => {
    const commit = await git(root, 'rev-parse', 'HEAD');
    const done = await publishRun(shareConfig(home), await reportAt(home, commit), { env: PUSH, cwd: root });

    expect(done).toMatchObject({ published: { written: expect.arrayContaining([MAP_ENTRY]) } });
    expect((await onMainline())?.commit).toBe(commit);
  });

  it('stays the mainline\'s when a branch publishes', async () => {
    await suiteAt(PUSH);
    const mainline = await onMainline();
    commitAll('on a branch');

    expect(await suiteAt(BRANCH)).toMatchObject({ line: { kind: 'branch', name: 'feat' }, published: { written: ['suite-v1/unit'] } });
    expect(await onMainline()).toEqual(mainline);
  });
});

describe('a map that is not of the commit published', () => {
  const left = async (done: ReturnType<typeof suiteAt>) => describePublish(shareConfig(home), await done).filter((line) => line.startsWith('left out'));

  it('is left out where none was made, and the record publishes without it', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'unmapped'));

    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: no code map is kept for this checkout; `variance index` makes one.']);
    expect(await onMainline()).toBeUndefined();
  });

  it('is left out when the source moved after it was made, until `variance index` makes it again', async () => {
    await writeFile(join(root, 'packages/lone/src/index.ts'), "import { core } from '@t/core';\nexport const lone = () => core();\n");
    commitAll('lone takes core');

    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: the source moved after it was made; `variance index` makes it again.']);

    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    expect(await left(suiteAt(PUSH))).toEqual([]);
    expect((await onMainline())?.published?.map.packages.find((one) => one.package === '@t/lone')?.takes).toEqual(['@t/core']);
  });

  it('is left out of a report made at another commit than the checkout stands on', async () => {
    const first = await git(root, 'rev-parse', 'HEAD');
    commitAll('second');
    const done = await publishRun(shareConfig(home), await reportAt(home, first), { env: PUSH, cwd: root });

    expect(done).toMatchObject({ unpublished: [`the map: this checkout is at ${await git(root, 'rev-parse', 'HEAD')}, and what is published is of ${first}`] });
  });
});
