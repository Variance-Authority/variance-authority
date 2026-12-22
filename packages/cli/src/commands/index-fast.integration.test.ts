/// <depends path="../bin.ts" />
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { checkout, unprepared } from './index-checkout.fixture.js';
import { followUpsLockPath, followUpsLogPath, holdFollowUps } from './index-follow-ups.js';

/**
 * `variance index --fast-index`: the index for a job that only selects or
 * orders tests, with nothing made that only a question reads.
 */

const cwd = process.cwd();
const binary = fileURLToPath(new URL('../../dist/variance', import.meta.url));
/** A pid no process holds: above every platform's limit. */
const GONE = 2 ** 30;

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-index-fast-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string; started: number }> {
  let out = '';
  let err = '';
  let started = 0;
  const code = await main(argv, {
    out: (text) => { out += text; },
    err: (text) => { err += text; },
    detach: () => { started += 1; return undefined; },
    apart: () => { started += 1; return undefined; },
  });
  return { code, out, err, started };
}

/** What the follow-ups leave beside the index of a checkout that records nothing. */
function followUpsOf(at: string): readonly string[] {
  return [`${at}.map`, `${at}.help.bin`, join(dirname(at), 'dependency-lexicon.bin')];
}

describe('variance index --fast-index', () => {
  it('writes the index, makes none of the follow-ups and starts no process', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);

    const { code, out, started } = await run(['index', '--fast-index']);

    expect(out).toBe(`source index built: 2 files, at ${at}\n`);
    expect(code).toBe(EXIT_CLEAN);
    expect(started).toBe(0);
    expect(existsSync(at)).toBe(true);
    expect(followUpsOf(at).filter((path) => existsSync(path))).toEqual([]);
    expect(existsSync(followUpsLockPath(at))).toBe(false);
  });

  it('leaves a question to name the step it lacks, which then makes the follow-ups', async () => {
    const root = await checkout();
    await run(['index', '--fast-index']);

    const asked = await run(['ask', 'symbol', '--name', 'unit']);

    expect(asked.code).toBe(EXIT_OPERATOR);
    expect(asked.err).toContain('variance index');
    expect((await run(['index'])).out).toBe(`source index updated: 2 files, 0 read again, at ${sourceIndexPath(root)}\n${unprepared(root)}`);
    expect((await run(['ask', 'symbol', '--name', 'widget'])).code).toBe(EXIT_CLEAN);
  });

  it('leaves the lock of a process that is gone, so the next reader still makes what it left', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);
    await run(['index', '--fast-index']);
    holdFollowUps(at, { pid: GONE, log: followUpsLogPath(at) });
    writeFileSync(join(root, 'src/unit.ts'), 'export const unit = 1;\nexport const added = 2;\n');

    expect((await run(['index', '--fast-index'])).out).toBe(`source index updated: 2 files, 1 read again, at ${at}\n`);

    expect(existsSync(followUpsLockPath(at))).toBe(true);
    const asked = await run(['ask', 'symbol', '--name', 'added']);
    expect(asked.err).toContain(`process ${GONE} ended before it finished`);
    expect(asked.code).toBe(EXIT_CLEAN);
  });

  it('leaves the follow-ups of an older index to say they are older', async () => {
    const root = await checkout();
    writeFileSync(join(root, 'package.json'), '{"name":"root","private":true,"workspaces":["src"]}\n');
    writeFileSync(join(root, 'src/package.json'), '{"name":"one","exports":"./widget.ts"}\n');
    await run(['index']);
    writeFileSync(join(root, 'src/unit.ts'), 'export const unit = 1;\nexport const added = 2;\n');

    await run(['index', '--fast-index']);

    expect((await run(['ask', 'orient'])).out).toContain('This map was folded from an earlier source index; `variance index` folds it again.');
  });

  it('is refused beside a flag that says how the follow-ups are made', async () => {
    await checkout();
    for (const flag of ['--wait', '--follow-ups']) {
      const { code, err } = await run(['index', '--fast-index', flag]);
      expect(code).toBe(EXIT_OPERATOR);
      expect(err).toContain(`index: --fast-index makes none of the follow-ups, and ${flag} makes them; pass one`);
    }
  });

  it.skipIf(process.platform === 'win32')('is answered by the package binary without Node on PATH', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);
    const tools = mkdtempSync(join(tmpdir(), 'va-index-fast-git-'));
    symlinkSync(execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), join(tools, 'git'));
    const native = (...flags: readonly string[]) =>
      spawnSync(binary, ['index', '--fast-index', ...flags], { cwd: root, env: { ...process.env, PATH: tools }, encoding: 'utf8' });

    const built = native();
    expect(`${built.stderr}${built.stdout}`).toBe(`source index built: 2 files, at ${at}\n`);
    expect(built.status).toBe(EXIT_CLEAN);
    expect(followUpsOf(at).filter((path) => existsSync(path))).toEqual([]);
    expect(existsSync(followUpsLockPath(at))).toBe(false);

    holdFollowUps(at, { pid: GONE, log: followUpsLogPath(at) });
    expect(native().stdout).toBe(`source index updated: 2 files, 0 read again, at ${at}\n`);
    expect(existsSync(followUpsLockPath(at))).toBe(true);
  });
});
