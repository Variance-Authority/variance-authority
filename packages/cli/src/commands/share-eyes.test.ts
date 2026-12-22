import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LineManifest } from '@variance-authority/core/share';
import type { RunReport } from '@variance-authority/report';
import { caseSectionsOf } from '@variance-authority/sense/cases';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import type { Config } from '../config.js';
import { unframe } from '../share-entries.js';
import type { Env } from '../share-lines.js';
import { shareLines } from './share.js';
import { suiteShare } from './suite-share.js';

/**
 * A record that kept Eyes journals leaves this machine only through a share,
 * and the share says that the journals went with it.
 *
 * Against a real repository, because the line a share writes to is git's answer.
 */

const run = promisify(execFile);
const PUSH: Env = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'main' };
const SAID = "suite-v1/unit carried its cases' Eyes journals: the record's eyes section went with it.";
const CASE = 'test/cart.test.ts > adds one item';
/** The section a recording run writes for one watched case that handed one journal over. */
const EYES = {
  watched: [CASE],
  journals: [{ case: CASE, attempt: 1, journal: { complete: true, attention: [{ kind: 'eyes-phase', phase: 'act', sequence: 0 }] } }],
};

let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-share-eyes-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

describe('a share of a record that kept Eyes journals', () => {
  it('names the journals among what `share --suite` uploads', async () => {
    const { dir } = await recorded({ eyes: true });
    const done = await suiteShare(dir, { suite: 'unit', publish: true, collected: join(home, 'collected.txt') }, { env: PUSH });
    expect(done.lines).toContain(SAID);
    expect(await uploadedEyes()).toEqual([EYES]);
  });

  it('names them among what a run\'s share uploads', async () => {
    const { dir, commit } = await recorded({ eyes: true });
    const config = {
      project: 'web',
      report: join(home, 'report.json'),
      share: { kind: 'directory', root: join(home, 'share'), mainlines: ['main'] },
      suites: [{ name: 'unit', carry: 'share' }],
    } as unknown as Config;
    // A branch line publishes what a run touched, so it needs no list of what the runner collects.
    const lines = await shareLines(config, { publish: true, report: await reportAt(commit) }, { env: await pullRequest(commit), cwd: dir });
    expect(lines[0]).toContain('suite-v1/unit');
    expect(lines).toContain(SAID);
    expect(await uploadedEyes()).toEqual([EYES]);
  });

  it('says nothing of Eyes for a record that kept none', async () => {
    const { dir } = await recorded({ eyes: false });
    const done = await suiteShare(dir, { suite: 'unit', publish: true, collected: join(home, 'collected.txt') }, { env: PUSH });
    expect(done.lines.join('\n')).not.toContain('Eyes');
    expect(done.lines[0]).toContain('wrote suite-v1/unit');
    expect(await uploadedEyes()).toEqual([]);
  });

  it('says nothing of Eyes when the section is one this build cannot read, which the share drops', async () => {
    const { dir, commit } = await recorded({ eyes: 'newer' });
    const done = await suiteShare(dir, { suite: 'unit', publish: true, collected: join(home, 'collected.txt') }, { env: PUSH });
    expect(done.lines.join('\n')).not.toContain('Eyes');
    expect(done.lines[0]).toContain('wrote suite-v1/unit');
    const config = {
      project: 'web',
      report: join(home, 'report.json'),
      share: { kind: 'directory', root: join(home, 'share'), mainlines: ['main'] },
      suites: [{ name: 'unit', carry: 'share' }],
    } as unknown as Config;
    const lines = await shareLines(config, { publish: true, report: await reportAt(commit) }, { env: await pullRequest(commit), cwd: dir });
    expect(lines[0]).toContain('suite-v1/unit');
    expect(lines.join('\n')).not.toContain('Eyes');
    expect(await uploadedEyes()).toEqual([]);
  });
});

/**
 * The Eyes section of every record the share holds, read back from the bytes it was given.
 *
 * Through each line's manifest, and only the `suite-v1` entries it names: a line
 * holds other entries, a branch's suite index among them, which are not framed.
 * Handed to `unframe`, that index's bytes fail on whichever line its commit's
 * hash happens to put first, so the recording credited this file with a refusal
 * it never meant to test.
 */
async function uploadedEyes(): Promise<readonly unknown[]> {
  const root = join(home, 'share');
  const manifests = (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name === 'manifest.json')
    .map((entry) => entry.parentPath);
  const sections: unknown[] = [];
  for (const line of manifests) {
    const { entries } = JSON.parse(await readFile(join(line, 'manifest.json'), 'utf8')) as LineManifest;
    for (const held of entries.filter((entry) => entry.name.startsWith('suite-v1/'))) {
      const parts = unframe(await readFile(join(line, 'entries', held.digest)));
      if (typeof parts === 'string') throw new Error(`${held.name} on ${line}: ${parts}`);
      const eyes = caseSectionsOf(parts.get('coverage.bin')!).eyes;
      if (eyes === undefined) continue;
      const { watched, journals } = JSON.parse(Buffer.from(eyes).toString('utf8')) as Record<string, unknown>;
      sections.push({ watched, journals });
    }
  }
  return sections;
}

/** A checkout at one pushed commit, holding a record of `unit` given to a directory share. */
async function recorded(options: { readonly eyes: boolean | 'newer' }): Promise<{ dir: string; commit: string }> {
  const dir = await mkdtemp(join(home, 'repo-'));
  const origin = await mkdtemp(join(home, 'origin-'));
  await git(origin, 'init', '--bare', '--quiet');
  await git(dir, 'init', '--quiet', '-b', 'main');
  await git(dir, 'config', 'user.email', 'test@example.com');
  await git(dir, 'config', 'user.name', 'Test');
  await git(dir, 'remote', 'add', 'origin', origin);
  await git(dir, 'commit', '--quiet', '--allow-empty', '-m', 'commit 0');
  const commit = await git(dir, 'rev-parse', 'HEAD');
  await git(dir, 'push', '--quiet', 'origin', 'main');
  await git(dir, 'fetch', '--quiet', 'origin');

  const share = { kind: 'directory', root: join(home, 'share'), mainlines: ['main'] };
  await writeFile(join(dir, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share }));
  const record = testCoverageFile(dir, { suite: 'unit' });
  await mkdir(dirname(record), { recursive: true });
  // A later build's section, which this build keeps on the machine and never reads.
  const eyes = Buffer.from(`${JSON.stringify(options.eyes === 'newer' ? { version: 2, journals: 'elsewhere' } : { version: 1, ...EYES })}\n`);
  const index = encodeExecutionIndex({ tests: [{ id: CASE, file: 'test/cart.test.ts', name: 'adds one item' }], modules: [] });
  await writeTestCoverage(
    record,
    { version: 3, instrumentation: 'fixture', commit, tests: [], modules: [] },
    { index, ...(options.eyes === false ? {} : { eyes }) },
  );
  await writeFile(commitRunsFile(record), JSON.stringify({ commit, first: '', latest: '', runs: 1, files: [], standing: [] }));
  await writeFile(join(home, 'collected.txt'), '');
  return { dir, commit };
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await run('git', args, { cwd })).stdout.trim();
}

/** The environment of a pull request from `feat/x` whose head is `head`. */
async function pullRequest(head: string): Promise<Env> {
  const event = join(home, `event-${head}.json`);
  const repo = { full_name: 'acme/web' };
  await writeFile(event, JSON.stringify({ pull_request: { head: { sha: head, repo }, base: { repo } } }));
  return { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'pull_request', GITHUB_HEAD_REF: 'feat/x', GITHUB_EVENT_PATH: event };
}

async function reportAt(commit: string): Promise<string> {
  const path = join(home, `run-${commit}.json`);
  await writeFile(path, JSON.stringify({
    runVersion: 1,
    identity: { renderer: 'playwright-chromium', engine: 'chromium@131', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
    observations: [],
    run: { id: 'run-1', commit },
    // A report publishes only with a suite index, which its composition gives.
    composition: {
      subjects: ['page/footer'],
      components: [{
        component: 'TodoFooter', subjects: ['page/footer'], instances: 1, examples: ['page/footer'],
        within: [], createdBy: [], renders: [], tokens: [], variants: 1, renderings: 1,
      }],
    },
    lexicon: {
      version: 1,
      fields: ['components'],
      subjects: [{ subject: 'page/footer', boundaries: 1, terms: { components: ['TodoFooter'] } }],
    },
  } as unknown as RunReport));
  return path;
}
