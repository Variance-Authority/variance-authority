/// <depends path="../bin.ts" />
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { committedCheckout } from './committed-checkout.fixture.js';
import { checkout, unprepared } from './index-checkout.fixture.js';
import { indexOutput } from './index-command.js';

/**
 * `variance index` in a worktree whose primary checkout is indexed: the index
 * and the publications beside it start from the primary's, and the lines say
 * which one each started from and what it did with it.
 */

const cwd = process.cwd();

// A repository's index turn sits in its cache, so a test's own cache is its own turn.
beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-index-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

describe('variance index in a worktree', () => {
  it("builds or repairs a worktree's index from its primary checkout's, naming the one it started from", async () => {
    const root = await checkout();
    await indexOutput({ cwd: root });
    const [worktree, damaged] = ['worktree', 'damaged'].map((name) => join(realpathSync(mkdtempSync(join(tmpdir(), 'va-index-worktree-'))), name));
    for (const at of [worktree!, damaged!]) execFileSync('git', ['worktree', 'add', '--quiet', '--detach', at], { cwd: root, stdio: 'pipe' });
    writeFileSync(join(worktree!, 'src/unit.ts'), 'export const unit = 2;\n');
    mkdirSync(dirname(sourceIndexPath(damaged!)), { recursive: true });
    writeFileSync(sourceIndexPath(damaged!), 'not an index');

    expect(await indexOutput({ cwd: worktree! })).toBe(
      `source index built from the one at ${sourceIndexPath(root)}: 2 files, 1 read again, at ${sourceIndexPath(worktree!)}\n${unprepared(worktree!).replace('dependency lexicon: ', 'dependency lexicon: kept: ')}`,
    );
    expect((await indexOutput({ cwd: damaged! })).split('\n')[0]).toBe(
      `source index repaired from the one at ${sourceIndexPath(root)}: 2 files, 0 read again, at ${sourceIndexPath(damaged!)}`,
    );
  });

  it("starts a worktree's code map, dependency lexicon and questions from its primary checkout's, and answers as a cold index of it does", async () => {
    const root = await committedCheckout('va-index-seed-', {
      'package.json': JSON.stringify({ private: true, workspaces: ['packages/*'] }),
      'packages/cart/package.json': JSON.stringify({ name: '@t/cart', exports: { '.': './src/index.ts' } }),
      'packages/cart/src/index.ts': "export { priceOf } from './price.js';\nexport const currency = 'EUR';\n",
      'packages/cart/src/price.ts': 'export const priceOf = (amount: number) => amount * 1.2;\n',
      'packages/checkout/package.json': JSON.stringify({ name: '@t/checkout', dependencies: { '@t/cart': '*' } }),
      'packages/checkout/src/total.ts': "import { priceOf, currency } from '@t/cart';\nexport const total = (amount: number) => `${priceOf(amount)} ${currency}`;\n",
      // Enough files that a one-file edit stays a working layer, which readying folds only past a tenth of the base.
      ...Object.fromEntries(Array.from({ length: 40 }, (_, at) => [`packages/checkout/src/step-${at}.ts`, `export const step${at} = ${at};\n`])),
    });
    await indexOutput({ cwd: root });
    const [same, edited] = ['same', 'edited'].map((name) => join(realpathSync(mkdtempSync(join(tmpdir(), 'va-index-seed-worktree-'))), name));
    for (const at of [same!, edited!]) {
      execFileSync('git', ['worktree', 'add', '--quiet', '--detach', at], { cwd: root, stdio: 'pipe' });
      symlinkSync(join(root, 'node_modules'), join(at, 'node_modules'), 'dir');
    }
    writeFileSync(join(edited!, 'packages/cart/src/price.ts'), 'export const priceOf = (amount: number) => amount * 1.25;\n');
    const line = (lines: readonly string[], name: string): string | undefined => lines.find((at) => at.startsWith(`${name}: `));

    const kept = (await indexOutput({ cwd: same! })).split('\n');
    const updated = (await indexOutput({ cwd: edited! })).split('\n');

    expect(line(kept, 'code map')).toMatch(/; kept, because /u);
    expect(line(kept, 'dependency lexicon')).toMatch(/^dependency lexicon: (unchanged, nothing read|kept): /u);
    expect(line(kept, 'questions')).toMatch(/^questions: kept at /u);
    expect(updated[0]).toBe(`source index built from the one at ${sourceIndexPath(root)}: 43 files, 1 read again, at ${sourceIndexPath(edited!)}`);
    expect(line(updated, 'code map')).toMatch(/; (kept|updated from what moved)\b/u);
    expect(line(updated, 'dependency lexicon')).toMatch(/^dependency lexicon: (kept|1 changed source file read): /u);
    expect(line(updated, 'questions')).toMatch(/^questions: published at /u);

    // The same questions of a cold index of each worktree, in a cache of its own.
    const asked = async (at: string): Promise<string[]> => {
      process.chdir(at);
      const answers: string[] = [];
      for (const argv of [['ask', 'symbol', '--name', 'priceOf'], ['ask', 'uses', '--name', 'priceOf'], ['covering', '--file', 'packages/cart/src/price.ts']]) {
        // The time a snapshot was published is the one difference a cold index makes.
        answers.push((await run(argv)).out.replaceAll(process.env.VARIANCE_AUTHORITY_CACHE!, '<cache>').replace(/^Snapshot \S+ /gmu, 'Snapshot <at> '));
      }
      return answers;
    };
    const seeded = { same: await asked(same!), edited: await asked(edited!) };
    const cold: Record<string, string[]> = {};
    for (const [name, at] of [['same', same!], ['edited', edited!]] as const) {
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-index-cold-cache-')));
      expect((await indexOutput({ cwd: at })).split('\n')[0]).toBe(`source index built: 43 files, at ${sourceIndexPath(at)}`);
      cold[name] = await asked(at);
    }
    expect(cold).toEqual(seeded);
  });

  it("keeps the primary's dependency lexicon when the primary's node_modules holds only a tool's cache and the worktree has none", async () => {
    const root = await committedCheckout('va-index-dot-', {
      'package.json': JSON.stringify({ private: true, workspaces: ['packages/*'] }),
      'packages/cart/package.json': JSON.stringify({ name: '@t/cart', exports: { '.': './src/index.ts' } }),
      'packages/cart/src/index.ts': 'export const currency = 1;\n',
      'packages/checkout/package.json': JSON.stringify({ name: '@t/checkout', dependencies: { '@t/cart': '*', lodash: '*' } }),
      'packages/checkout/src/total.ts': "import { currency } from '@t/cart';\nimport lodash from 'lodash';\nexport const total = [currency, lodash];\n",
    });
    // No package is installed: only a tool keeps its cache there.
    rmSync(join(root, 'node_modules'));
    mkdirSync(join(root, 'node_modules/.cache/some-tool'), { recursive: true });
    await indexOutput({ cwd: root });
    const worktree = join(realpathSync(mkdtempSync(join(tmpdir(), 'va-index-dot-worktree-'))), 'worktree');
    execFileSync('git', ['worktree', 'add', '--quiet', '--detach', worktree], { cwd: root, stdio: 'pipe' });

    const lines = (await indexOutput({ cwd: worktree })).split('\n');

    expect(lines.find((at) => at.startsWith('dependency lexicon: '))).toMatch(/^dependency lexicon: (unchanged, nothing read|kept): /u);
  });
});
