import { execFileSync } from 'node:child_process';
import { copyFile, cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findEntry, readLine } from '@variance-authority/core/share';
import { decodeMap, MAP_ENTRY } from '@variance-authority/report/map';
import { prepareCodeMap } from '@variance-authority/sense/code-map';
import { sourceIndexChain, sourceIndexPath } from '@variance-authority/sense/source-index';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { lineCellOf, type Env } from '../share-lines.js';
import { collectedBoth, DISCOUNTS, git, PUSH, ranWhole, recordIn, reportAt, shareConfig } from './mainline-fixture.js';
import { describePublish, publishRun } from './share.js';
import { indexUpToCheckout } from './source-graph.js';
import { publishSuite } from './suite-share.js';
import { suitesShare } from './share-suites.js';
import { mappedWorkspace } from './view-map.fixture.js';

/** The code map as a publish puts it on the mainline's line, for a Tribunal to draw. */

vi.mock('./source-graph.js', async (original) => {
  const own = await original<typeof import('./source-graph.js')>();
  return { ...own, indexUpToCheckout: vi.fn(own.indexUpToCheckout) };
});

let home: string;
let root: string;
const ENDPOINT = 'https://tribunal.example.test/share';
const HTTP = { kind: 'http', endpoint: ENDPOINT, mainlines: ['main'] };
const BRANCH: Env = { ...PUSH, GITHUB_REF_NAME: 'feat' };

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-map-share-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  vi.stubGlobal('fetch', store());
  root = await mappedWorkspace({ 'variance.config.json': configured(HTTP) });
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await Promise.all([home, root].map((at) => rm(at, { recursive: true, force: true })));
});

/** Stands the case in a workspace whose config holds `share` from the start: a process reads a config once. */
async function sharedBy(share: object) {
  await rm(root, { recursive: true, force: true });
  root = await mappedWorkspace({ 'variance.config.json': configured(share) });
}

const configured = (share: object) =>
  JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' }, ui: { kind: 'unit', carry: 'share' } }, share });

/** A store that answers a share's requests as a Tribunal does, from memory. */
function store() {
  const held = new Map<string, Uint8Array>();
  return async (url: string, init: RequestInit = {}) => {
    if (init.method === undefined) return held.has(url) ? new Response(held.get(url)!.slice(), { headers: { etag: '"held"' } }) : new Response(null, { status: 404 });
    held.set(url, init.body as Uint8Array);
    return new Response(null, { status: 204 });
  };
}

const tribunal = () => ({ ...shareConfig(home), share: HTTP }) as ReturnType<typeof shareConfig>;

/** The published map of mainline `main`, and the commit its entry names; undefined where the line holds none. */
async function onMainline() {
  const cell = await lineCellOf(tribunal());
  if (cell === undefined || 'kind' in cell) throw new Error('the fixture configures an http share');
  const line = { kind: 'mainline', name: 'main' } as const;
  const read = await readLine(cell, line);
  if ('kind' in read) return undefined;
  const held = findEntry(read.manifest, MAP_ENTRY);
  if ('kind' in held) return undefined;
  const bytes = await read.entry(held);
  return bytes instanceof Uint8Array ? { commit: held.commit, published: decodeMap(bytes) } : undefined;
}

/** `unit`, recorded whole at `HEAD`. */
async function recorded() {
  const commit = await git(root, 'rev-parse', 'HEAD');
  await recordIn(root, commit, ['test/total.test.ts'], [DISCOUNTS]);
  await ranWhole(testCoverageFile(root, { suite: 'unit' }), commit);
}

/** The record `unit` holds, as the suite `ui` recorded it too. */
const recordedToo = () => cp(dirname(testCoverageFile(root, { suite: 'unit' })), dirname(testCoverageFile(root, { suite: 'ui' })), { recursive: true });

/** `unit`, recorded whole at `HEAD`, published by the build `env` describes. */
async function suiteAt(env: Env) {
  await recorded();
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
    const done = await publishRun(tribunal(), await reportAt(home, commit), { env: PUSH, cwd: root });

    expect(done).toMatchObject({ published: { written: expect.arrayContaining([MAP_ENTRY]) } });
    expect((await onMainline())?.commit).toBe(commit);
  });

  it('stays the mainline\'s when a branch publishes', async () => {
    await suiteAt(PUSH);
    const mainline = await onMainline();
    expect(mainline).toBeDefined();
    commitAll('on a branch');

    expect(await suiteAt(BRANCH)).toMatchObject({ line: { kind: 'branch', name: 'feat' }, published: { written: ['suite-v1/unit'] } });
    expect(await onMainline()).toEqual(mainline);
  });

  it('goes once with a publish of several suites, beside the first that has a record', async () => {
    await recorded();
    expect((await published()).lines.filter((line) => line.includes(MAP_ENTRY))).toHaveLength(1);

    await recordedToo();
    expect((await published()).lines.filter((line) => line.includes(MAP_ENTRY))).toHaveLength(1);
  });

  it('is neither sent to a share no Tribunal reads nor missed there', async () => {
    await sharedBy(shareConfig(home).share!);

    const done = await suiteAt(PUSH);
    expect(done).toMatchObject({ published: { written: ['suite-v1/unit'] } });
    expect(done).not.toHaveProperty('unpublished');
  });
});

/** `share --publish` of every suite, by a build of the mainline. */
async function published() {
  const collected = join(home, 'collected');
  await mkdir(collected, { recursive: true });
  for (const suite of ['ui', 'unit']) await copyFile(await collectedBoth(home), join(collected, `${suite}.txt`));
  return suitesShare(root, { publish: true, records: [], collected }, { env: PUSH });
}

describe('a map that is not of the commit published', () => {
  const left = async (done: ReturnType<typeof suiteAt>) => describePublish(tribunal(), await done).filter((line) => line.startsWith('left out'));

  it('is left out where none was made, and the record publishes without it', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'unmapped'));

    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: no code map is kept for this checkout; `variance index` makes one.']);
    expect(await onMainline()).toBeUndefined();
  });

  it('is left out, once for every suite, where several publish', async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'unmapped'));
    await recorded();
    await recordedToo();
    const { lines } = await published();

    expect(lines.filter((line) => line.startsWith('wrote suite-v1/'))).toHaveLength(2);
    expect(lines.filter((line) => line.startsWith('left out the map'))).toHaveLength(1);
  });

  it('is left out when its index cannot be read or updated, and the record publishes without it', async () => {
    vi.mocked(indexUpToCheckout).mockRejectedValueOnce(new Error('the index is damaged'));

    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: the index is damaged.']);

    vi.mocked(indexUpToCheckout).mockResolvedValueOnce('the source index could not be updated to the checkout');
    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: the source index could not be updated to the checkout.']);
  });

  it('is left out when the source moved after it was made, until `variance index` makes it again', async () => {
    await writeFile(join(root, 'packages/lone/src/index.ts'), "import { core } from '@t/core';\nexport const lone = () => core();\n");
    commitAll('lone takes core');

    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: the source moved after it was made; `variance index` makes it again.']);

    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    expect(await left(suiteAt(PUSH))).toEqual([]);
    expect((await onMainline())?.published?.map.packages.find((one) => one.package === '@t/lone')?.takes).toEqual(['@t/core']);
  });

  it('is left out when it was made from edits the commit does not hold, and not for an edit it does not read', async () => {
    await writeFile(join(root, 'collected.txt'), 'a file the job wrote');
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    expect(await left(suiteAt(PUSH))).toEqual([]);

    await writeFile(join(root, 'packages/lone/src/index.ts'), "import { core } from '@t/core';\nexport const lone = () => core();\n");
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: packages/lone/src/index.ts differs from the commit published, so the map may not be of it.']);

    await git(root, 'checkout', '--', '.');
    await writeFile(join(root, 'packages/lone/package.json'), JSON.stringify({ name: '@t/alone', version: '1.0.0' }));
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: packages/lone/package.json differs from the commit published, so the map may not be of it.']);

    await git(root, 'checkout', '--', '.');
    await rm(join(root, 'packages/lone/src/index.ts'));
    await prepareCodeMap(root, undefined, await updateSourceIndex(root));
    expect(await left(suiteAt(PUSH))).toEqual(['left out the map: packages/lone/src/index.ts differs from the commit published, so the map may not be of it.']);
  });

  it('leaves the source index whole for the record it rides, where the source moved after both were made', async () => {
    await sharedBy({ ...HTTP, sourceIndex: true });
    const edit = async (text: string) => {
      await writeFile(join(root, 'packages/lone/src/index.ts'), text);
      commitAll(text);
    };
    await edit('export const lone = () => 2;\n');
    await updateSourceIndex(root);
    expect((await sourceIndexChain(sourceIndexPath(root)))?.segments.length).toBeGreaterThan(1);
    await edit('export const lone = () => 3;\n');

    const done = await suiteAt(PUSH);
    expect(done).toMatchObject({ published: { written: ['suite-v1/unit', expect.stringMatching(/^source-index/)] } });
    expect(done).toMatchObject({ unpublished: [expect.stringMatching(/^the map: the source moved/)] });
  });

  it('is left out of a report made at another commit than the checkout stands on', async () => {
    const first = await git(root, 'rev-parse', 'HEAD');
    commitAll('second');
    const done = await publishRun(tribunal(), await reportAt(home, first), { env: PUSH, cwd: root });

    expect(done).toMatchObject({ unpublished: [`the map: this checkout is at ${await git(root, 'rev-parse', 'HEAD')}, and what is published is of ${first}`] });
  });
});
