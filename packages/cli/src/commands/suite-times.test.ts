import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { cloneOf, git, published } from './mainline-fixture.js';
import { changeStart, suiteTimes } from './suite-times.js';

describe('the times a sharded run places its files by', () => {
  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-times-cache-')));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads them from the record a selection reads', async () => {
    const root = mkdtempSync(join(tmpdir(), 'va-times-'));
    await writeTestCoverage(testCoverageFile(root), {
      version: 3,
      instrumentation: 'fixture',
      commit: 'a'.repeat(40),
      tests: [
        { file: 'a.test.ts', complete: true, preconditions: [], duration: 1200 },
        { file: 'b.test.ts', complete: true, preconditions: [] },
      ],
      modules: [],
    });

    expect(await suiteTimes({ root })).toEqual({
      recording: testCoverageFile(root),
      commit: 'a'.repeat(40),
      read: `sha256:${createHash('sha256').update(readFileSync(testCoverageFile(root))).digest('hex')}`,
      times: new Map([['a.test.ts', 1200]]),
      untimed: ['b.test.ts'],
    });
  });

  it("reads them from the mainline's record in a checkout that ran nothing, as a selection does", async () => {
    const home = await realpath(mkdtempSync(join(tmpdir(), 'va-times-mainline-')));
    const { first, origin } = await published(home);
    const clone = await cloneOf(home, origin);

    const times = await suiteTimes({ root: clone, suite: 'unit' });

    expect(times).toMatchObject({ commit: first });
    expect(times).not.toHaveProperty('unread');
  });

  it("fetches no record for a run that only orders its files by them, and reads the one already fetched", async () => {
    const home = await realpath(mkdtempSync(join(tmpdir(), 'va-times-held-')));
    const { origin } = await published(home);
    const clone = await cloneOf(home, origin);

    expect(await suiteTimes({ root: clone, suite: 'unit', fetch: 'never' })).toMatchObject({ unread: 'nothing is recorded there' });
    await suiteTimes({ root: clone, suite: 'unit' });
    expect(await suiteTimes({ root: clone, suite: 'unit', fetch: 'never' })).not.toHaveProperty('unread');
  });

  it('starts the change where the branch left the mainline, for a record a run on the branch took', async () => {
    const home = await realpath(mkdtempSync(join(tmpdir(), 'va-times-from-')));
    const { first, origin } = await published(home);
    const clone = await cloneOf(home, origin);
    await git(clone, 'checkout', '--quiet', '-b', 'topic');
    await git(clone, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--quiet', '--allow-empty', '-m', 'the change');
    const head = await git(clone, 'rev-parse', 'HEAD');

    expect(await changeStart({ root: clone, commit: head })).toBe(first);
    expect(await changeStart({ root: clone, commit: first })).toBe(first);
  });

  it('names no start of the change in a checkout that knows no mainline', async () => {
    const root = await realpath(mkdtempSync(join(tmpdir(), 'va-times-alone-')));
    await git(root, 'init', '--quiet');
    await git(root, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '--quiet', '--allow-empty', '-m', 'alone');

    expect(await changeStart({ root, commit: await git(root, 'rev-parse', 'HEAD') })).toBeUndefined();
  });

  it('says where it looked when nothing is recorded', async () => {
    const root = mkdtempSync(join(tmpdir(), 'va-times-bare-'));

    expect(await suiteTimes({ root })).toEqual({ recording: testCoverageFile(root), unread: 'nothing is recorded there' });
  });
});
