import { mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParsedCarry } from '../carry-args.js';
import { runCarry } from './carry.js';
import { merge } from './carry-merge.fixture.js';
import { commitIn, git } from './carry-pushed.fixture.js';
import { changedSince } from './since.js';

/**
 * Where `carry restore` says a pull request's change starts, and the commit it
 * restores a recording of. They are one commit until the head is newer than
 * the mainline's record.
 */

type Cut = 'before' | 'record' | 'merged';

/**
 * `main` holds `before`, `record`, the commit its record was made at, and
 * `merged`, another pull request's `a.js`. The pull request changes `b.js`, cut
 * from the one named, and its job starts on the host's merge into `main`'s tip.
 */
async function pullRequest(cut: Cut): Promise<{ clone: string; commits: Record<Cut, string>; head: string }> {
  const at = await mkdtemp(join(tmpdir(), 'carry-start-'));
  const upstream = join(at, 'upstream');
  await mkdir(upstream);
  git(upstream, 'init', '-q', '-b', 'main');
  const before = await commitIn(upstream, 'variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'actions-cache' } } }));
  const record = await commitIn(upstream, 'record.js', 'record\n');
  const merged = await commitIn(upstream, 'a.js', 'a\n');
  const commits = { before, record, merged };
  git(upstream, 'checkout', '-q', '-b', 'pull', commits[cut]);
  const head = await commitIn(upstream, 'b.js', 'b\n');
  git(upstream, 'checkout', '-q', '-b', 'host', 'main');
  git(upstream, '-c', 'user.name=github', '-c', 'user.email=g@h', 'merge', '-q', '--no-ff', '--no-edit', head);
  git(upstream, 'checkout', '-q', 'main');
  const clone = join(at, 'clone');
  git(at, 'clone', '-q', '--no-local', '--no-single-branch', '--branch', 'host', upstream, clone);
  return { clone, commits, head };
}

/** What `carry restore` prints in `clone` on the pull request, and the files its `base` says the change touched. */
async function restored(clone: string): Promise<{ base: string | undefined; changed: readonly string[]; key: string | undefined }> {
  vi.spyOn(process, 'cwd').mockReturnValue(clone);
  let outputs = '';
  const env = { GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/pull/3/merge', GITHUB_BASE_REF: 'main', GITHUB_SHA: 'f'.repeat(40), GITHUB_RUN_ID: '1' };
  const parsed: ParsedCarry = { command: 'carry', direction: 'restore', format: 'github' };
  await runCarry(parsed, { out: (text) => void (outputs += text), err: () => {} }, async () => ({ names: ['main'] }), env);
  const base = /^base=(.*)$/mu.exec(outputs)?.[1];
  return {
    base,
    changed: base === undefined ? [] : await changedSince(base),
    key: /^suite-unit-key=.*:([0-9a-f]{40})$/mu.exec(outputs)?.[1],
  };
}

afterEach(() => vi.restoreAllMocks());

describe("where a pull request's change starts", () => {
  it("is where the head left the mainline when that is newer than the record, whose own commit is still what is restored", async () => {
    const { clone, commits, head } = await pullRequest('merged');
    expect(await merge(clone, commits.record, { head })).toMatchObject({ exit: 0 });

    expect(await restored(clone)).toEqual({ base: commits.merged, changed: ['b.js'], key: commits.record });
  });

  it.each(['record', 'before'] as const)("is the record's commit when the head was cut at or before it: %s", async (cut) => {
    const { clone, commits, head } = await pullRequest(cut);
    expect(await merge(clone, commits.record, { head })).toMatchObject({ exit: 0 });

    expect(await restored(clone)).toEqual({ base: commits.record, changed: ['b.js'], key: commits.record });
  });

  it.each(['merged', 'record', 'before'] as const)("is the base tip on the host's own merge, wherever the head was cut: %s", async (cut) => {
    const { clone, commits } = await pullRequest(cut);

    expect(await restored(clone)).toEqual({ base: commits.merged, changed: ['b.js'], key: commits.merged });
  });

  it('stays the first parent when the clone cannot say where the head left the mainline', async () => {
    const { clone, commits, head } = await pullRequest('merged');
    expect(await merge(clone, commits.record, { head })).toMatchObject({ exit: 0 });
    git(clone, 'update-ref', '-d', 'refs/remotes/origin/main');

    // Wider than the change, never narrower.
    expect(await restored(clone)).toEqual({ base: commits.record, changed: ['a.js', 'b.js'], key: commits.record });
  });

  it('stays the first parent when the job runs again after the mainline took the head', async () => {
    const { clone, commits, head } = await pullRequest('merged');
    expect(await merge(clone, commits.record, { head })).toMatchObject({ exit: 0 });
    git(clone, 'update-ref', 'refs/remotes/origin/main', head);

    // The head is on the mainline now, so a change started there would be empty.
    expect(await restored(clone)).toEqual({ base: commits.record, changed: ['a.js', 'b.js'], key: commits.record });
  });

  it('stays the first parent when the job runs on the commit that landed', async () => {
    const { clone, commits } = await pullRequest('record');
    git(clone, 'update-ref', 'refs/remotes/origin/main', 'HEAD');

    expect(await restored(clone)).toEqual({ base: commits.merged, changed: ['b.js'], key: commits.merged });
  });
});
