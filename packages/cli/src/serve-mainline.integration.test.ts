/// <depends path="./bin.ts" />
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { RunReport } from '@variance-authority/report';
import { writeRunReport } from '@variance-authority/report/file';
import type { Config } from './config.js';
import { publishRun } from './commands/share.js';
import { REPORT, ask, git, session, writeConfig, type Answer } from './serve.fixture.js';

/**
 * `variance serve` in a checkout with no report of its own, where every answer
 * is read from a mainline: the record the share holds, its subject costs, and
 * the line `docs_landed` measures from, which the server selects as `variance
 * ask` does.
 */

describe('`variance serve` in a checkout with no report', () => {
  it('answers from the mainline record the share holds, and every answer names the commit it read', async () => {
    const { checkout, commit } = await checkoutWithShare();
    try {
      const result = await ask<Answer>('tools/call', { name: 'variance_summary' }, checkout);
      expect(result.content[0]!.text).toMatch(new RegExp(`^report: read from mainline main, evaluated at ${commit}, [^;\n]*\\.\n\n`));
    } finally {
      await rm(checkout, { recursive: true, force: true });
    }
  });

  it('answers from this checkout\'s own run once it is written, and the comparison across the two says what it compared', async () => {
    const { checkout, commit } = await checkoutWithShare();
    const server = session(checkout);
    try {
      const first = await server.request<Answer>('tools/call', { name: 'variance_summary' });
      expect(first.content[0]!.text).toMatch(/^report: read from mainline main, /);

      await writeRunReport(join(checkout, 'report.json'), { ...REPORT, observations: [{ subject: 'page/home', verdict: 'changed' }] } as unknown as RunReport);
      const compared = await server.request<Answer>('tools/call', { name: 'variance_diff' });
      expect(compared.content[0]!.text).toMatch(new RegExp(
        `^report: this checkout's own run, compared with the report the previous answer read from mainline main at ${commit}\\.\n\nThe current state differs`,
      ));
      const own = await server.request<Answer>('tools/call', { name: 'variance_summary' });
      expect(own.content[0]!.text).not.toMatch(/^report: /);
      const again = await server.request<Answer>('tools/call', { name: 'variance_diff' });
      expect(again.content[0]!.text).toMatch(/^The current state matches the previous invocation\./);
    } finally {
      server.close();
      await rm(checkout, { recursive: true, force: true });
    }
  });

  it('answers where the time goes from the mainline, and a mainline with none is refused without closing the connection', async () => {
    const timed = await checkoutWithShare(true);
    const bare = await checkoutWithShare();
    const server = session(bare.checkout);
    try {
      const answer = await ask<Answer>('tools/call', { name: 'variance_costs' }, timed.checkout);
      expect(answer.content[0]!.text).toContain('1.2 s  src/home.stories.tsx  1 subject');

      const refused = await server.request<Answer & { readonly isError?: boolean }>('tools/call', { name: 'variance_costs' });
      expect(refused.isError).toBe(true);
      expect(refused.content[0]!.text).toMatch(/no subject costs on the mainline/);
      const after = await server.request<Answer>('tools/call', { name: 'variance_summary' });
      expect(after.content[0]!.text).toMatch(/^report: read from mainline main, /);
    } finally {
      server.close();
      await rm(timed.checkout, { recursive: true, force: true });
      await rm(bare.checkout, { recursive: true, force: true });
    }
  });

  it('measures `docs_landed` from the mainline `variance ask` selects, and refuses with its sentence where none is', async () => {
    const shared = await checkoutWithShare();
    await git(shared.checkout, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    const unselected = await mkdtemp(join(tmpdir(), 'variance-serve-unselected-'));
    await git(unselected, 'init', '--quiet', '-b', 'main');
    await writeRunReport(join(unselected, 'report.json'), REPORT);
    await writeConfig(unselected);
    try {
      const answer = await ask<Answer>('tools/call', { name: 'docs_landed', arguments: { files: ['src'] } }, shared.checkout);
      expect(answer.content[0]!.text).toMatch(/^src: 0 commits landed since \S+ on refs\/remotes\/origin\/main at /mu);

      const refused = await ask<Answer>('tools/call', { name: 'docs_landed', arguments: { files: ['src'] } }, unselected);
      expect(refused.isError).toBe(true);
      expect(refused.content[0]!.text).toContain('No mainline to measure from: none is configured, the remote names no head branch');
    } finally {
      await rm(shared.checkout, { recursive: true, force: true });
      await rm(unselected, { recursive: true, force: true });
    }
  });

  it('refuses to start when the share cannot be reached, and says which lines it asked and why', async () => {
    const checkout = await mkdtemp(join(tmpdir(), 'variance-serve-unreachable-'));
    const closed = createServer();
    await new Promise<void>((listening) => closed.listen(0, '127.0.0.1', listening));
    const endpoint = `http://127.0.0.1:${String((closed.address() as AddressInfo).port)}`;
    await new Promise((done) => closed.close(done));
    try {
      await git(checkout, 'init', '--quiet', '-b', 'main');
      await writeConfig(checkout, { report: { path: 'report.json', carry: 'share' }, share: { kind: 'http', endpoint, mainlines: ['main'] } });
      await expect(ask('tools/list', undefined, checkout)).rejects.toThrow(
        new RegExp(`mainline main: ${endpoint}/mainline/main/manifest\\.json: fetch failed: .*ECONNREFUSED`),
      );
    } finally {
      await rm(checkout, { recursive: true, force: true });
    }
  });
});

/** A repository on `main` with one commit, and CI's run for it published to a directory share its config names. */
async function checkoutWithShare(timed = false): Promise<{ readonly checkout: string; readonly commit: string }> {
  const checkout = await mkdtemp(join(tmpdir(), 'variance-serve-share-'));
  await git(checkout, 'init', '--quiet', '-b', 'main');
  await git(checkout, '-c', 'user.email=test@example.com', '-c', 'user.name=Test', 'commit', '--quiet', '--allow-empty', '-m', 'one');
  const commit = await git(checkout, 'rev-parse', 'HEAD');
  const share = { kind: 'directory', root: join(checkout, 'share'), mainlines: ['main'] } as const;
  await writeConfig(checkout, { report: { path: 'report.json', carry: 'share' }, share });
  // CI's run, written somewhere this checkout's configured report is not.
  const ci = join(checkout, 'ci', 'run.json');
  const observations = timed ? [{ subject: 'page/home', verdict: 'unchanged', costMs: 1234, declaredIn: 'src/home.stories.tsx' }] : REPORT.observations;
  await writeRunReport(ci, { ...REPORT, observations, run: { id: 'ci', commit }, composition: { subjects: ['page/home'], components: [] } } as unknown as RunReport);
  const config = { project: 'mounted', report: join(checkout, 'report.json'), share, reportCarry: 'share' } as unknown as Config;
  const env = { GITHUB_ACTIONS: 'true', GITHUB_EVENT_NAME: 'push', GITHUB_REF_TYPE: 'branch', GITHUB_REF_NAME: 'main' };
  const written = ['suite-index-v2', 'report-v1', ...(timed ? ['subject-costs-v1'] : [])];
  expect(await publishRun(config, ci, { env, cwd: checkout })).toMatchObject({ published: { written } });
  return { checkout, commit };
}
