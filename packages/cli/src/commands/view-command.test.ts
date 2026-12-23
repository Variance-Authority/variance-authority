// compass: variance-authority.reach.crossings
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { type DrawnMap, listedDirectories } from '@variance-authority/report/map';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { decodeTestCoverage, encodeTestCoverage } from '@variance-authority/sense/coverage';
import { recordOfCases, withCaseSections } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
// Sense publishes the readers of the case index and of attempts and not their
// writers, which only a recording run calls, so this writes a record the way that run does.
import { attemptsSection } from '../../../sense/src/test-selection/__fixtures__/attempts.js';
import { compress, TEXT } from '../../../sense/src/test-selection/column-codec.js';
import { encodeAsSetExecutionIndex } from '../../../sense/src/test-selection/execution-set-format.js';
import { OperatorError } from '../exit.js';
import { viewOutput } from './view-command.js';
import { serveLiveView } from './view-live-server.js';
import { mapFrom } from './view-map-from.js';
import { viewMap } from './view-map-read.js';
import { commitTo, mappedWorkspace, noPackage, onePackage, recordWorkspace } from './view-map.fixture.js';

/** What `variance view` writes and prints: one file at a fixed place, carrying the record whole. */

let root: string;

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-cache-')));
  root = mkdtempSync(join(tmpdir(), 'va-view-'));
  execFileSync('git', ['init', '--quiet', root]);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const COVERAGE = {
  version: 3,
  instrumentation: 'fixture',
  tests: [{ file: 'a.test.ts', duration: 5, start: 1_800_000_000_000, complete: true, preconditions: [] }],
  modules: [{ file: 'src/a.ts', sourceDigest: 'd', instrumented: true, blocks: [{ ordinal: 0, kind: 'module' as const, digest: 'b', name: '', path: '', startLine: 1, endLine: 1, source: true, testFiles: ['a.test.ts'] }] }],
};

function record(): Buffer {
  const at = testCoverageFile(root, {});
  mkdirSync(dirname(at), { recursive: true });
  const bytes = Buffer.from(encodeTestCoverage(COVERAGE));
  writeFileSync(at, bytes);
  return bytes;
}

/** The record the page carries, inflated. */
function carried(html: string): Uint8Array {
  const base64 = /<script id="recording" type="application\/octet-stream">([^<]*)<\/script>/u.exec(html)![1]!;
  return new Uint8Array(gunzipSync(Buffer.from(base64, 'base64')));
}

describe('variance view', () => {
  it('writes the page at the cache path, prints that path, and carries the whole record', async () => {
    const bytes = record();

    const { out, err } = await viewOutput({ command: 'view' }, root);

    const path = `${cacheRootFor(root)}/variance-view.html`;
    expect(out).toBe(`${path}\n`);
    expect(err).toBe('');
    const html = readFileSync(path, 'utf8');
    expect(decodeTestCoverage(carried(html))).toEqual(decodeTestCoverage(bytes));
    expect(html).toContain(`data-record-size="${bytes.length}"`);
  });

  it('refuses, naming where it looked, when nothing is recorded', async () => {
    await expect(viewOutput({ command: 'view' }, root)).rejects.toThrow(OperatorError);
    await expect(viewOutput({ command: 'view' }, root)).rejects.toThrow(/^view: nothing is recorded at .*, and no code map is kept for this checkout; `variance index` makes one$/u);
  });

  it('refuses, saying there are no packages to draw, when nothing is recorded and no manifest names one', async () => {
    await expect(viewOutput({ command: 'view' }, await noPackage())).rejects.toThrow(/^view: nothing is recorded at .*, and there are no packages to draw: /u);
  });

  it('writes the Map alone when a checkout has a source index and no record, and refuses a suite asked for by name', async () => {
    const indexed = await mappedWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }) });

    const { out, err } = await viewOutput({ command: 'view' }, indexed);

    const html = readFileSync(out.trim(), 'utf8');
    const map = JSON.parse(/<script id="map" type="application\/json">([^<]*)<\/script>/u.exec(html)![1]!) as { packages: { package: string }[] };
    expect(map.packages.map((held) => held.package)).toContain('@t/kit');
    expect(html).not.toContain('<script id="recording"');
    expect(err).toMatch(/^view: nothing is recorded at .*; the page holds the Map alone\n$/u);
    await expect(viewOutput({ command: 'view', suite: 'unit' }, indexed)).rejects.toThrow(/^view: nothing is recorded at /u);
  });

  it.each([
    ['names the project the root manifest names', { name: 'R&D' }, 'R&amp;D · variance view', 'R&amp;D · Run report'],
    ['names no project where the root manifest has no name', { private: true }, 'variance view', 'Run report'],
  ])('%s, in the title and the heading', async (_, manifest, title, heading) => {
    writeFileSync(join(root, 'package.json'), JSON.stringify(manifest));
    record();

    const html = readFileSync((await viewOutput({ command: 'view' }, root)).out.trim(), 'utf8');

    expect([/<title>(.*?)<\/title>/u.exec(html)![1], /<h1>(.*?)<\/h1>/u.exec(html)![1]]).toEqual([title, heading]);
  });

  it('names the project of the checkout, not of the package it is run from', async () => {
    const inside = join(root, 'packages', 'kit');
    mkdirSync(inside, { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'whole' }));
    writeFileSync(join(inside, 'package.json'), JSON.stringify({ name: '@whole/kit' }));
    record();

    const html = readFileSync((await viewOutput({ command: 'view' }, inside)).out.trim(), 'utf8');

    expect(/<title>(.*?)<\/title>/u.exec(html)![1]).toBe('whole · variance view');
  });

  it('refuses a suite absent from the root configuration', async () => {
    const indexed = await mappedWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }) });
    await expect(viewOutput({ command: 'view', suite: 'other' }, indexed)).rejects.toThrow('no suite is declared as other');
  });

  it('serves the live Map routes and reports that a single package declares no workspace', async () => {
    const server = await serveLiveView({ command: 'view live' }, await onePackage());
    try {
      expect((await fetch(server.url)).status).toBe(200);
      expect((await fetch(new URL('another', server.url))).status).toBe(404);
      expect((await fetch(new URL('map', server.url), { method: 'POST' })).status).toBe(404);
      const workspace = await fetch(new URL('map?workspace=1', server.url));
      expect(workspace.status).toBe(400);
      expect(await workspace.json()).toMatchObject({ error: 'view: the checkout declares no workspace.' });
    } finally {
      await server.close();
    }
  });

  it('starts the live Map when the workspace declaration is unreadable and reports it on selection', async () => {
    const indexed = await mappedWorkspace();
    commitTo(indexed, 'package.json', JSON.stringify({ workspaces: false }));
    const server = await serveLiveView({ command: 'view live' }, indexed);
    try {
      expect((await fetch(server.url)).status).toBe(200);
      const workspace = await fetch(new URL('map?workspace=1', server.url));
      expect(workspace.status).toBe(400);
      expect(await workspace.json()).toMatchObject({ error: expect.stringMatching(/workspaces/u) });
    } finally {
      await server.close();
    }
  });

  it('requires a published package map for a path', async () => {
    await expect(viewOutput({ command: 'view', from: 'src/a.ts' }, root))
      .rejects.toThrow(/^view: no code map is kept for this checkout/u);
  });

  it('refuses a package map when its source index disappeared', async () => {
    const indexed = await mappedWorkspace();
    const map = viewMap(indexed);
    rmSync(sourceIndexPath(indexed));
    await expect(mapFrom(indexed, map, 'packages/kit/src/index.ts'))
      .rejects.toThrow(/run `variance index` to prepare the source tree/u);
  });

  it('refuses to combine the package map with another source-index publication', async () => {
    const indexed = await mappedWorkspace();
    const map = viewMap(indexed);
    expect(map).toMatchObject({ current: true });
    if ('unread' in map) throw new Error(map.unread);
    await expect(mapFrom(indexed, { ...map, indexDigest: 'another publication' }, 'packages/kit/src/index.ts'))
      .rejects.toThrow(/the source index moved after the code map was made/u);
  });

  it('carries reached package layers up every area that contains them', async () => {
    const indexed = await mappedWorkspace({
      'packages/core/src/index.ts': "export { lone as core } from '../../lone/src/index.js';\n",
    });
    const map = viewMap(indexed);
    if ('unread' in map) throw new Error(map.unread);
    const areas = ['1', '1.1', '1.2', '2'].map((id) => ({ id, name: id, packages: 8, low: 10, high: 12, median: 11 }));
    const packages = map.packages.map((one) => ({
      ...one,
      area: one.package === '@t/kit' ? '1.1' : one.package === '@t/core' || one.package === '@t/lone' ? '1.2' : '2',
    }));

    const scoped = await mapFrom(indexed, { ...map, packages, areas }, 'packages/kit/src/index.ts');

    expect(scoped.packages.map((one) => one.package)).toEqual(['@t/core', '@t/kit', '@t/lone']);
    expect(scoped.areas).toEqual([
      { id: '1', name: '1', packages: 3, low: 1, high: 3, median: 2 },
      { id: '1.1', name: '1.1', packages: 1, low: 3, high: 3, median: 3 },
      { id: '1.2', name: '1.2', packages: 2, low: 1, high: 2, median: 2 },
    ]);
  });

  it('keeps records of excluded packages out of a scoped root package', async () => {
    const indexed = await mappedWorkspace({ 'starter.ts': 'export const start = () => 1;\n' });
    recordWorkspace(indexed);

    const html = readFileSync((await viewOutput({ command: 'view', from: 'starter.ts' }, indexed)).out.trim(), 'utf8');
    const under = /<script id="under" type="application\/json">([^<]*)<\/script>/u.exec(html)![1]!;
    expect(JSON.parse(under)).toEqual([-1, -1, -1]);
  });

  it('carries the listed folder each recorded source file is under, as the addon says', async () => {
    const indexed = await mappedWorkspace();
    recordWorkspace(indexed);

    const html = readFileSync((await viewOutput({ command: 'view' }, indexed)).out.trim(), 'utf8');

    const carries = (id: string): unknown => JSON.parse(new RegExp(`<script id="${id}" type="application/json">([^<]*)</script>`, 'u').exec(html)![1]!);
    const listed = [...listedDirectories(carries('map') as DrawnMap).keys()];
    expect((carries('under') as number[]).map((at) => listed[at])).toEqual(['packages/app/src', 'packages/core/src', 'packages/kit/src']);
  });

  it('carries a history that says why it holds no series where no share is configured', async () => {
    record();

    const { out } = await viewOutput({ command: 'view' }, root);

    const html = readFileSync(out.trim(), 'utf8');
    const history = /<script id="history" type="application\/json">([^<]*)<\/script>/u.exec(html)![1]!;
    expect(JSON.parse(history)).toEqual({ unread: 'no share is configured, so no mainline record is kept' });
  });

  it.each([
    ['a share section that does not parse', { kind: 'http', endpoint: '//user:hunter2@nowhere' }, /^the share section of the configuration does not parse; `variance doctor` says why$/u],
    ['a git share this clone has no remote for', { kind: 'git', mainlines: ['main'] }, /^the share could not be opened: /u],
    ['a share no mainline is named for, by the config, the remote or the event', { kind: 'directory', root: 'share' }, /^no mainline could be chosen for this checkout$/u],
  ])('carries a history that says why it holds no series, for %s, and draws the page', async (_, share, why) => {
    vi.stubEnv('GITHUB_EVENT_PATH', undefined);
    writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ share }));
    record();

    const { out } = await viewOutput({ command: 'view' }, root);

    const html = readFileSync(out.trim(), 'utf8');
    const history = /<script id="history" type="application\/json">([^<]*)<\/script>/u.exec(html)![1]!;
    expect(JSON.parse(history)).toEqual({ unread: expect.stringMatching(why) });
  });

  it('carries the machine each test file ran on, as the runs beside the record name it, and nothing where none are there', async () => {
    record();
    const ran = (html: string) => /<script id="ran" type="application\/json">([^<]*)<\/script>/u.exec(html)?.[1];

    expect(ran(readFileSync((await viewOutput({ command: 'view' }, root)).out.trim(), 'utf8'))).toBeUndefined();

    writeFileSync(commitRunsFile(testCoverageFile(root, {})), JSON.stringify({ latest: '2026-11-27T05:13:00.000Z', runs: 1, landings: [{ files: ['a.test.ts'], machine: { arch: 'x64', cores: 2 } }] }));
    const html = readFileSync((await viewOutput({ command: 'view' }, root)).out.trim(), 'utf8');

    expect(JSON.parse(ran(html)!)).toEqual({ files: { 'a.test.ts': 'x64, 2 cores' } });
  });

  it.each([
    ['kept', attemptsSection([{ case: 'one', attempt: 1, ended: 'failed' }], ['one']), true],
    ['not kept, for a field the addon does not know', compress(Buffer.from(JSON.stringify({ version: 2, cases: [null], more: 1 })), TEXT), false],
  ])('tells the page whether the attempts are kept, as the addon says: %s', async (_, attempts, kept) => {
    const at = testCoverageFile(root, {});
    mkdirSync(dirname(at), { recursive: true });
    const index = encodeAsSetExecutionIndex({ tests: [{ id: 'one', file: 'a.test.ts', name: 'one', stopped: false }], modules: [] });
    writeFileSync(at, withCaseSections(encodeTestCoverage(COVERAGE), { index, attempts }));

    const { out } = await viewOutput({ command: 'view' }, root);

    expect(readFileSync(out.trim(), 'utf8').includes('data-attempts="kept"')).toBe(kept);
  });

  it('writes the page of a record that holds cases and no coverage, with the runs beside it', async () => {
    const at = testCoverageFile(root, {});
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, recordOfCases({ index: encodeAsSetExecutionIndex({ tests: [{ id: 'a', file: 'a.test.ts', name: 'waits', duration: 3 }], modules: [] }) }));
    writeFileSync(commitRunsFile(at), JSON.stringify({ latest: '2026-11-27T05:13:00.000Z', runs: 1, landings: [{ files: ['a.test.ts'], machine: { arch: 'x64', cores: 2 } }] }));

    expect(existsSync((await viewOutput({ command: 'view' }, root)).out.trim())).toBe(true);
  });
});
