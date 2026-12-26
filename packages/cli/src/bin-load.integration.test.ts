/// <depends path="./bin.ts" />
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { describe, expect, it } from 'vitest';
import { awaitFollowUps } from './commands/index-follow-ups.js';

/**
 * What the program loads before it answers.
 *
 * Every command pays for the modules the program loads, whether it calls them or
 * not, and an agent runs `variance select` and `variance index` on every edit.
 * So a command loads what it calls: neither the version, `index` nor `select` loads
 * the pixel, Storybook, MCP, history or help packages none of them calls; the
 * help is loaded by the follow-ups `index` leaves to another process.
 * Counted by package, from a load hook in the spawned program, so the count is
 * the same on a machine of any speed. The program runs as on a workstation, where
 * `index` hands its follow-ups to a process of their own: that process inherits the
 * hook, so each load is written with the process that made it, and only the
 * program's own are counted.
 */

const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));

/** The modules a run of the built program loaded, as URLs; the run must answer with 0. `indexed` publishes a generation first, unhooked, as a question needs. */
async function modulesLoaded(args: readonly string[], config?: object, indexed = false): Promise<string[]> {
  const at = realpathSync(mkdtempSync(join(tmpdir(), 'va-bin-load-')));
  // The index is made from git's listing, and `select` reads what changed since a commit, so the run stands in a checkout that has one.
  spawnSync('git', ['init', '-q'], { cwd: at });
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false'];
  spawnSync('git', [...identity, 'commit', '-q', '--allow-empty', '-m', 'start'], { cwd: at });
  if (config !== undefined) writeFileSync(join(at, 'variance.config.json'), JSON.stringify(config));
  if (indexed) {
    const index = spawnSync(process.execPath, [BIN, 'index', '--no-git'], { cwd: at, encoding: 'utf8', env: { ...process.env, CI: 'true' } });
    if (index.status !== 0) throw new Error(`\`variance index\` exited ${String(index.status)}: ${index.stderr}`);
  }
  const hook = join(at, 'hook.mjs');
  const loaded = join(at, 'loaded.txt');
  writeFileSync(
    hook,
    "import { registerHooks } from 'node:module';\n" +
      "import { appendFileSync } from 'node:fs';\n" +
      'registerHooks({ load(url, context, next) {\n' +
      `  appendFileSync(${JSON.stringify(loaded)}, process.pid + ' ' + url + '\\n');\n` +
      '  return next(url, context);\n' +
      '} });\n',
  );
  // `CI=false` is how a workstation is told apart from a CI job, which makes the follow-ups itself.
  let urls: string[];
  try {
    const run = spawnSync(process.execPath, ['--import', hook, BIN, ...args], { cwd: at, encoding: 'utf8', env: { ...process.env, CI: 'false' } });
    if (run.error !== undefined || run.status !== 0) throw new Error(`\`variance ${args.join(' ')}\` exited ${String(run.status)}: ${run.error?.message ?? run.stderr}`);
    const own = `${String(run.pid)} `;
    urls = readFileSync(loaded, 'utf8')
      .split('\n')
      .filter((line) => line.startsWith(own))
      .map((line) => line.slice(own.length));
    // The follow-ups were started by this test, so it waits for them before it deletes where they write.
    await awaitFollowUps(sourceIndexPath(at), () => undefined);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
  return urls;
}

/** The packages a run of the built program loaded, by name, each once. */
async function packagesLoaded(args: readonly string[], config?: object, indexed = false): Promise<string[]> {
  const names = (await modulesLoaded(args, config, indexed))
    .map((url) => /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(url)?.[1] ?? /\/packages\/([^/]+)\/dist\//.exec(url)?.[1])
    .filter((name) => name !== undefined);
  return [...new Set(names)].sort();
}

/** Packages that hold pixels, Storybook, MCP, history or the help, none of which these commands call. */
const UNCALLED = ['help', 'history', 'mcp', 'observe', 'png', 'pngjs', 'remote', 'renderer', 'storybook'];

/** Packages a question about names never calls: the pictures a report is drawn from. */
const NOT_ASKED = ['raster'];

describe('what the program loads before it answers', () => {
  it.each([['--version'], ['--help'], ['index', '--no-git'], ['select', '--format', 'vitest']])('loads no pixel, Storybook, MCP, history or help package for `%s`', async (...args) => {
    const loaded = await packagesLoaded(args);
    expect(loaded).toContain('cli');
    expect(loaded.filter((name) => UNCALLED.includes(name))).toEqual([]);
  });

  // A question about names reads the source index, never a pixel: a half-built `png` or
  // `observe` dist must not stop it, and every `ask` an agent runs pays for what it loads. In this empty, indexed checkout nothing declares the name, which is an answer, so the run exits 0.
  it.each([['ask', 'uses', '--name', 'x'], ['ask', 'symbol', '--name', 'x'], ['ask', 'search', '--query', 'x']])('loads only what a name question calls for `%s %s %s %s`', async (...args) => {
    const loaded = await packagesLoaded(args, undefined, true);
    expect(loaded).toContain('cli');
    expect(loaded.filter((name) => [...NOT_ASKED, 'observe', 'png', 'pngjs', 'renderer', 'storybook'].includes(name))).toEqual([]);
  });

  // `sense` answers many questions, and a command loads the part that answers its own: a name
  // is not a selection, and neither a name nor a selection reads the gates Janus looks for.
  it.each([
    { args: ['ask', 'symbol', '--name', 'x'], uncalled: ['test-selection/select.js', 'janus/'] },
    { args: ['index', '--no-git'], uncalled: ['test-selection/select.js', 'janus/'] },
    { args: ['select', '--format', 'vitest'], uncalled: ['janus/'] },
  ])('loads no part of `sense` that answers another question for `$args`', async ({ args, uncalled }) => {
    const sense = (await modulesLoaded(args, undefined, args[0] === 'ask')).flatMap((url) => url.split('/packages/sense/dist/')[1] ?? []);
    expect(sense.length).toBeGreaterThan(0);
    expect(sense.filter((path) => uncalled.some((part) => path.startsWith(part)))).toEqual([]);
  });

  // `ci-info` is read before any command, to know whether the program may leave work running; the
  // flag table refuses a mistyped flag and a path outside the checkout with one module each, and
  // reads a span such as `--since 2w` with the one grammar `landed --after` shares.
  // Every process, this one too, watches its own memory before it answers, through the
  // memory ceiling's entry and the addon it calls, and nothing else of `sense`.
  it('loads no package root outside the CLI to print its version', async () => {
    const outside = (await modulesLoaded(['--version'])).filter((url) => url.startsWith('file:') && !url.includes('/packages/cli/'));
    expect(outside.filter((url) => !url.includes('/node_modules/ci-info/')).map((url) => /\/packages\/(.+)$/.exec(url)?.[1] ?? url)).toEqual([
      'core/dist/nearest.js',
      'sense/dist/checkout-path.js',
      'core/dist/span.js',
      'sense/dist/memory-ceiling.js',
      'sense/dist/addon.cjs',
    ]);
  });

  // A command the config-reading half answers loads its own modules, not every command's.
  it('loads no other command\'s package for `comment --marker`', async () => {
    const config = {
      project: 'shop',
      profile: 'chromium',
      viewport: { width: 1280, height: 800 },
      retention: 'ephemeral',
      subjects: { kind: 'list', ids: ['cart/empty'], collector: './collector.mjs' },
      fonts: [],
    };
    const loaded = await packagesLoaded(['comment', '--marker'], config);
    expect(loaded).toContain('cli');
    expect(loaded.filter((name) => [...UNCALLED, 'distill', 'report', 'vantage'].includes(name))).toEqual([]);
  });
});
