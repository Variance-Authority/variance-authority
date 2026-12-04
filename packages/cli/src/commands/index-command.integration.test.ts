/// <depends path="../bin.ts" />
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeSegment } from '@variance-authority/core/segment';
import { publishedHead } from '@variance-authority/help';
import { prepareCodeMap, sourceIndexPath, updateSourceIndex } from '@variance-authority/sense';
import { afterEach, beforeEach, describe, expect, it, onTestFailed, onTestFinished, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { committedCheckout } from './committed-checkout.fixture.js';
import { checkout, unprepared, unwalkable } from './index-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { awaitFollowUps, followUpsLockPath, followUpsLogPath, heldBy, holdFollowUps, readiedFollowUps, reserveFollowUps } from './index-follow-ups.js';

/**
 * `variance index`, the pipeline step every graph reader reads after.
 *
 * Its lines are what a pipeline log shows, so the assertions are on the lines:
 * built, then updated with nothing read again, then updated with one file read
 * again after an edit. These checkouts record nothing, so the code map and the
 * journeys lines say why neither is prepared.
 */

const cwd = process.cwd();
const BIN = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));
const PACKAGE = fileURLToPath(new URL('../..', import.meta.url));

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

/** Stderr that holds nothing but steps: each one's name, then its name with how long it took. */
const STEPS_ONLY = /^(  [^\n]+\n)*$/u;

describe('variance index', () => {
  it('names each step on stderr as it starts, and again with how long it took, so stdout stays the answer', async () => {
    const root = await checkout();

    const { out, err } = await run(['index']);

    expect(out).toBe(`source index built: 2 files, at ${sourceIndexPath(root)}\n${unprepared(root)}`);
    const lines = err.split('\n').filter((line) => line !== '');
    for (const step of [
      `reading every file of ${root}, because there is no index to update`,
      'readying the index for the follow-ups',
      'writing the code map',
      'writing the journeys',
      'writing the dependency lexicon',
      'writing the questions',
    ]) {
      expect(lines).toContain(`  ${step}`);
      expect(lines.some((line) => new RegExp(`^  ${escaped(step)} — \\d+\\.\\ds$`, 'u').test(line))).toBe(true);
    }
  });

  it('builds, then updates in place, naming how many files it read again', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);

    expect(await run(['index'])).toEqual({
      code: EXIT_CLEAN,
      out: `source index built: 2 files, at ${at}\n${unprepared(root)}`,
      err: expect.stringMatching(STEPS_ONLY),
    });
    const published = publishedHead(root, at)?.generatedAt;
    expect(published).toEqual(expect.any(String));
    expect(await indexOutput({ cwd: root }))
      .toBe(`source index updated: 2 files, 0 read again, at ${at}\n${unprepared(root, published)}`);

    // A source edit that asks for nothing the catalogue lacks keeps it.
    writeFileSync(join(root, 'src/unit.ts'), 'export const unit = 2;\n');
    expect(await indexOutput({ cwd: root })).toBe(`source index updated: 2 files, 1 read again, at ${at}\n` +
      unprepared(root).replace('dependency lexicon: ', 'dependency lexicon: kept: '));
  });

  it("waits while another checkout's index holds the repository's index turn, and names that process and its checkout once", async () => {
    const root = await checkout();
    const elsewhere = `${root}-beside`;
    execFileSync('git', ['worktree', 'add', '--quiet', '-b', 'beside', elsewhere], { cwd: root, stdio: 'pipe' });
    // The holder says so from inside its turn, and lets go on the first line it reads.
    const holder = spawn(process.execPath, ['--input-type=module', '-e', [
      "const { inIndexTurn } = await import('@variance-authority/sense');",
      `await inIndexTurn(${JSON.stringify(elsewhere)}, () => new Promise((resolve) => { process.stdout.write('held\\n'); process.stdin.once('data', resolve); }), () => {}, () => {});`,
    ].join('\n')], { cwd: PACKAGE, env: process.env });
    let stderr = '';
    holder.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    onTestFailed(() => { console.error(`the holder's stderr:\n${stderr}`); });
    onTestFinished(() => { holder.kill(); });
    await new Promise<void>((resolve, reject) => {
      holder.stdout.once('data', () => resolve());
      holder.once('exit', (code) => reject(new Error(`the holder exited with ${code}: ${stderr}`)));
    });
    const told: string[] = [];
    const release = (): void => { holder.stdin.write('\n'); };
    // Let go if nothing says it is waiting, so that silence fails the assertion
    // below rather than running into the test's timeout.
    const unheard = setTimeout(release, 2_000);
    onTestFinished(() => { clearTimeout(unheard); });

    const output = await indexOutput({ cwd: root, waiting: (text) => {
      told.push(text);
      // Hold on for eight of the waiter's 25 ms pauses, so a message said on
      // every try would be said eight times.
      if (told.length === 1) {
        clearTimeout(unheard);
        setTimeout(release, 200);
      }
    } });

    expect(told).toEqual([`waiting for process ${holder.pid}, which is indexing ${elsewhere}: an index uses every core, so checkouts of one repository take turns\n`]);
    expect(output).toBe(`source index built: 2 files, at ${sourceIndexPath(root)}\n${unprepared(root)}`);
  });

  // Windows has no owner, group and other bits.
  it.skipIf(process.platform === 'win32')('indexes on a machine whose temporary directory holds a turn directory others may write in, and leaves that directory as it found it', async () => {
    const root = await checkout();
    // A temporary directory of the test's own: the machine's is not this test's to change.
    const temporary = mkdtempSync(join(tmpdir(), 'va-index-machine-'));
    vi.stubEnv('TMPDIR', temporary);
    const left = join(temporary, `variance-authority-${process.getuid?.()}`);
    mkdirSync(left);
    chmodSync(left, 0o777);

    expect(await indexOutput({ cwd: root }))
      .toBe(`source index built: 2 files, at ${sourceIndexPath(root)}\n${unprepared(root)}`);
    expect(statSync(left).mode & 0o777).toBe(0o777);
    expect(readdirSync(left)).toEqual([]);
  });

  it("carries the scan's listing to the code map, and a map prepared with no scan says git listed the checkout again", async () => {
    const root = await checkout();
    const update = await updateSourceIndex(root);
    expect(update.listing).toBeDefined();
    expect((await prepareCodeMap(root, update.path, update)).prepared).toMatchObject({ relisted: false, walked: false });
    expect((await prepareCodeMap(root, update.path)).prepared).toMatchObject({ relisted: true, walked: false });
  });

  it('says an index another release wrote in its own format version was rebuilt, not repaired', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, encodeSegment('variance-authority-source-index', 15, {}));

    const { code, out } = await run(['index']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out.split('\n')[0]).toBe(`source index rebuilt over one written in format version 15: 2 files, 2 read again, at ${at}`);
  });

  it('reads from the working tree under `--no-git`, into the same index', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);

    expect((await run(['index', '--no-git'])).out).toBe(`source index built: 2 files, at ${at}\n${unprepared(root)}`);
    const published = publishedHead(root, at)?.generatedAt;
    expect(published).toEqual(expect.any(String));
    expect((await run(['index'])).out).toBe(`source index updated: 2 files, 0 read again, at ${at}\n${unprepared(root, published)}`);
  });

  it('keeps the index it published when the code map cannot be written, and says why there is no map', async () => {
    const root = await checkout();
    const at = sourceIndexPath(root);
    mkdirSync(`${at}.map`, { recursive: true });

    const indexed = await run(['index']);

    expect(indexed.code).toBe(EXIT_CLEAN);
    expect(indexed.out.split('\n')[0]).toBe(`source index built: 2 files, at ${at}`);
    expect(indexed.out.split('\n')[1]).toMatch(new RegExp(`^code map: not prepared: the code map at ${at}\\.map did not read: `, 'u'));
  });

  // Nothing recorded is an absence and exits clean; a recording git cannot walk
  // is a fault, and a pipeline that reads only the exit code must see it.
  it('exits as the operator\'s when git cannot read the commit the recording ran at, after every line', async () => {
    const root = await checkout();
    unwalkable(root);

    const { code, out } = await run(['index']);

    expect(out.split('\n')).toContain("journeys: not prepared: commit 0123456789ab is not in this checkout's object store. Fetch it with `git fetch origin 0123456789abcdef0123456789abcdef01234567`, or check out every commit: `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`");
    expect(out).toContain('questions: published at');
    expect(code).toBe(EXIT_OPERATOR);
  });

  // A detached walk exits after the command that started it, so its failure is
  // kept in its lock and told by the next command that reads the follow-ups.
  it('keeps a detached walk git cannot read in its lock, and the next reader of the follow-ups names it and exits as the operator\'s', async () => {
    const root = await checkout();
    unwalkable(root);
    const index = sourceIndexPath(root);
    holdFollowUps(index, { pid: process.pid, log: followUpsLogPath(index) });

    const detached = await run(['index', '--follow-ups']);

    expect(detached.code).toBe(EXIT_OPERATOR);
    expect(heldBy(index)?.failed).toEqual([expect.stringContaining('commit 0123456789ab is not in this checkout\'s object store')]);

    const searched = await run(['ask', 'search', '--query', 'widget']);

    expect(searched.out).toContain('widget');
    expect(searched.err).toContain(`process ${process.pid} could not walk the journeys \`variance index\` left to it: commit 0123456789ab is not in this checkout's object store`);
    expect(searched.err).not.toContain('so it is made now');
    expect(searched.code).toBe(EXIT_OPERATOR);
    expect(existsSync(followUpsLockPath(index))).toBe(false);
    expect((await run(['ask', 'search', '--query', 'widget'])).code).toBe(EXIT_CLEAN);
  });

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
    expect(line(updated, 'dependency lexicon')).toMatch(/^dependency lexicon: (unchanged, nothing read|kept|1 changed source file read): /u);

    // The same questions of a cold index of the edited worktree, in a cache of its own.
    process.chdir(edited!);
    const asked = async (): Promise<string[]> => {
      const answers: string[] = [];
      for (const argv of [['ask', 'symbol', '--name', 'priceOf'], ['ask', 'uses', '--name', 'priceOf'], ['covering', '--file', 'packages/cart/src/price.ts']]) {
        // The time a snapshot was published is the one difference a cold index makes.
        answers.push((await run(argv)).out.replaceAll(process.env.VARIANCE_AUTHORITY_CACHE!, '<cache>').replace(/^Snapshot \S+ /gmu, 'Snapshot <at> '));
      }
      return answers;
    };
    const answered = await asked();
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-index-cold-cache-')));
    expect((await indexOutput({ cwd: edited! })).split('\n')[0]).toBe(`source index built: 43 files, at ${sourceIndexPath(edited!)}`);
    expect(await asked()).toEqual(answered);
  });

  // Spawned, because CI is the runner's answer and `ci-info` reads it once, when
  // the process loads it: an environment stubbed inside this one is never asked.
  it('is the step a reader in CI names when nothing is published, and the refusal is the operator\'s', async () => {
    const root = await checkout();
    const env = { ...process.env, CI: 'true' };
    writeFileSync(join(root, 'src/unit.ts'), 'export const unit = 2;\n');

    const refused = spawnSync(process.execPath, [BIN, 'reach', '--since', 'HEAD'], { cwd: root, env, encoding: 'utf8' });
    expect(refused.status).toBe(EXIT_OPERATOR);
    expect(refused.stdout).toBe('');
    expect(refused.stderr).toContain('run `variance index` before this command');
    expect(refused.stderr).not.toContain('defect in the tool');
    expect(existsSync(sourceIndexPath(root))).toBe(false);

    const indexed = spawnSync(process.execPath, [BIN, 'index'], { cwd: root, env, encoding: 'utf8' });
    expect(indexed.status).toBe(EXIT_CLEAN);
    // Nothing is left running when the step ends: the follow-ups are its own lines.
    expect(indexed.stdout).not.toContain('follow-ups:');
    expect(indexed.stdout).toContain('questions: published at');
    const read = spawnSync(process.execPath, [BIN, 'reach', '--since', 'HEAD'], { cwd: root, env, encoding: 'utf8' });
    expect(read.status).toBe(EXIT_CLEAN);
    expect(read.stdout).toBe('src/unit.ts\nsrc/widget.ts\n');
  });

  it('publishes the questions with the time its update began reading, before the index it read was written', async () => {
    const root = await checkout();

    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const index = sourceIndexPath(root);
    const held = publishedHead(root, index);
    expect(Date.parse(held?.readStartedAt ?? '')).toBeLessThanOrEqual(statSync(index).mtimeMs);
    // One binary file holds the questions: no JSON value and no search beside it.
    expect(readdirSync(dirname(index)).filter((name) => name.includes('.help')).map((name) => name.replace(/\.help-tree\.[0-9a-f]+\.bin$/u, '.help-tree.<digest>.bin')).sort())
      .toEqual(['source-index.bin.help-tree.<digest>.bin', 'source-index.bin.help.bin']);
  });

  it('leaves a fresh checkout answering `ask search` from what `index` published', async () => {
    const root = await checkout();
    // A workstation, whatever runs this suite: `CI=false` is the one answer every vendor's variable yields to.
    const env = { ...process.env, CI: 'false' };
    const indexed = spawnSync(process.execPath, [BIN, 'index'], { cwd: root, env, encoding: 'utf8' });
    expect(indexed.status).toBe(EXIT_CLEAN);
    expect(indexed.stdout).toMatch(/^follow-ups: nothing has failed; process \d+ is still making .+\. The next variance command that reads them waits for it, and exits 2 with the reason if git could not read a walk\. Its lines are written to /mu);

    const searched = spawnSync(process.execPath, [BIN, 'ask', 'search', '--query', 'widget'], { cwd: root, env, encoding: 'utf8' });
    // The detached process may be done before the question is asked, and then nothing is waited on.
    expect(searched.stderr).toMatch(/^(waiting for process \d+ to finish .+\n)?$/u);
    expect(searched.status).toBe(EXIT_CLEAN);
    expect(searched.stdout).toContain('widget');
    expect(existsSync(followUpsLockPath(sourceIndexPath(root)))).toBe(false);
  });

  it('makes the follow-ups itself, and says so, when the process `index` left them to is gone', async () => {
    const root = await checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const index = sourceIndexPath(root);
    const gone = spawnSync(process.execPath, ['-e', '']).pid!;
    holdFollowUps(index, { pid: gone, log: followUpsLogPath(index) });

    const searched = await run(['ask', 'search', '--query', 'widget']);

    expect(searched.code).toBe(EXIT_CLEAN);
    expect(searched.err).toContain(`process ${gone} ended before it finished what \`variance index\` left to it, so it is made now`);
    // The index did not move since the run that published the questions, so they are kept.
    expect(searched.err).toContain(`questions: kept at ${publishedHead(root, index)?.generatedAt}, because the index and the manifests are the ones it was published from`);
    expect(existsSync(followUpsLockPath(index))).toBe(false);
  });

  it('waits on a live process holding the follow-ups, saying so once', async () => {
    const index = join(mkdtempSync(join(tmpdir(), 'va-follow-ups-')), 'source-index.bin');
    const lock = followUpsLockPath(index);
    writeFileSync(lock, '');
    // The holder's clock starts once the lock names it, so a slow spawn cannot release the lock before it is held.
    const holder = spawn(process.execPath, ['-e', `process.stdin.once('data', () => setTimeout(() => require('node:fs').rmSync(${JSON.stringify(lock)}), 200))`]);
    holdFollowUps(index, { pid: holder.pid!, log: followUpsLogPath(index) });
    holder.stdin.write('\n');
    const told: number[] = [];

    const waited = await awaitFollowUps(index, ({ pid }) => told.push(pid));

    expect(waited).toEqual({ held: true, lock: { pid: holder.pid, log: followUpsLogPath(index) }, finished: true });
    expect(told).toEqual([holder.pid]);
    expect(await awaitFollowUps(index, () => told.push(0))).toEqual({ held: false });
  });

  it('lets a reader of the source index alone go once a live holder has readied it, and keeps it waiting until then', async () => {
    const index = join(mkdtempSync(join(tmpdir(), 'va-follow-ups-')), 'source-index.bin');
    const log = followUpsLogPath(index);
    // The holder readies the index 200 ms after the lock names it, and lets go a second later.
    const holder = spawn(process.execPath, ['-e', [
      "const { renameSync, rmSync, writeFileSync } = require('node:fs');",
      `const lock = ${JSON.stringify(followUpsLockPath(index))};`,
      "process.stdin.once('data', () => setTimeout(() => {",
      `  writeFileSync(lock + '.tmp', JSON.stringify({ pid: process.pid, log: ${JSON.stringify(log)}, readied: true }));`,
      "  renameSync(lock + '.tmp', lock);",
      '  setTimeout(() => rmSync(lock), 1_000);',
      '}, 200));',
    ].join('\n')]);
    onTestFinished(() => { holder.kill(); });
    holdFollowUps(index, { pid: holder.pid!, log });
    holder.stdin.write('\n');
    const told: number[] = [];

    const waited = await awaitFollowUps(index, ({ pid }) => told.push(pid), 'readied');

    const readied = { pid: holder.pid, log, readied: true };
    expect(told).toEqual([holder.pid]);
    expect(waited).toEqual({ held: true, lock: readied, finished: true });
    // Still held: the code map, the journeys, the lexicon and the questions are not the reader's to wait for.
    expect(heldBy(index)).toEqual(readied);
    expect(await awaitFollowUps(index, () => told.push(0), 'readied')).toEqual({ held: true, lock: readied, finished: true });
    expect(told).toEqual([holder.pid]);
  });

  it('runs `select` past a live holder that has readied the index, while a command that reads the follow-ups waits it out', async () => {
    const root = await checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const index = sourceIndexPath(root);
    const lock = followUpsLockPath(index);
    const holder = spawn(process.execPath, ['-e', `process.stdin.once('data', () => setTimeout(() => require('node:fs').rmSync(${JSON.stringify(lock)}), 1_000))`]);
    onTestFinished(() => { holder.kill(); });
    holdFollowUps(index, { pid: holder.pid!, log: followUpsLogPath(index), readied: true });
    holder.stdin.write('\n');

    const selected = await run(['select', '--since', 'HEAD']);

    expect(selected.err).not.toContain('waiting for process');
    expect(heldBy(index)?.pid).toBe(holder.pid);

    const searched = await run(['ask', 'search', '--query', 'widget']);

    expect(searched.err).toContain(`waiting for process ${holder.pid} to finish the code map`);
    expect(existsSync(lock)).toBe(false);
  });

  it('leaves the follow-ups of a process that is gone to the next command that reads them, when `select` finds it', async () => {
    const root = await checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const index = sourceIndexPath(root);
    const gone = spawnSync(process.execPath, ['-e', '']).pid!;
    holdFollowUps(index, { pid: gone, log: followUpsLogPath(index) });

    const selected = await run(['select', '--since', 'HEAD']);

    expect(selected.err).not.toContain(`process ${gone} ended`);
    expect(heldBy(index)?.pid).toBe(gone);
  });

  it('marks the lock readied only while this process holds it', () => {
    const index = join(mkdtempSync(join(tmpdir(), 'va-follow-ups-')), 'source-index.bin');
    const log = followUpsLogPath(index);
    holdFollowUps(index, { pid: process.pid + 1, log });

    readiedFollowUps(index, process.pid);
    expect(heldBy(index)).toEqual({ pid: process.pid + 1, log });

    holdFollowUps(index, { pid: process.pid, log });
    readiedFollowUps(index, process.pid);
    expect(heldBy(index)).toEqual({ pid: process.pid, log, readied: true });
  });

  it('takes the follow-ups only once a live holder lets them go, so a second `index` never writes over the first one\'s process', async () => {
    const index = join(mkdtempSync(join(tmpdir(), 'va-follow-ups-')), 'source-index.bin');
    const lock = followUpsLockPath(index);
    // The holder's clock starts once the lock names it, so a slow spawn cannot release the lock before it is held.
    const holder = spawn(process.execPath, ['-e', `process.stdin.once('data', () => setTimeout(() => require('node:fs').rmSync(${JSON.stringify(lock)}), 200))`]);
    holdFollowUps(index, { pid: holder.pid!, log: followUpsLogPath(index) });
    holder.stdin.write('\n');
    const told: number[] = [];

    await reserveFollowUps(index, followUpsLogPath(index), ({ pid }) => told.push(pid));

    expect(told).toEqual([holder.pid]);
    expect(heldBy(index)).toEqual({ pid: process.pid, log: followUpsLogPath(index) });
  });

  it('refuses `--wait` beside `--follow-ups`', async () => {
    await checkout();

    const both = await run(['index', '--wait', '--follow-ups']);
    expect(both.code).toBe(EXIT_OPERATOR);
    expect(both.err).toContain('--wait and --follow-ups are two ways of making the follow-ups');
  });

  // A file where the cache directory should be, rather than a mode: a mode is
  // no refusal to root, and this has to refuse on every runner.
  it('refuses, naming what the file system refused, when the index cannot be written', async () => {
    const root = await checkout();
    const cache = join(mkdtempSync(join(tmpdir(), 'va-index-unwritable-')), 'cache');
    writeFileSync(cache, 'not a directory\n');
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);

    const refused = await run(['index']);

    expect(refused.code).toBe(EXIT_OPERATOR);
    expect(refused.out).toBe('');
    expect(refused.err).toMatch(new RegExp(`(^|\\n)source index not written: .+, at ${escaped(sourceIndexPath(root))}\\n`, 'u'));
    expect(refused.err).not.toContain('defect in the tool');
  });

  it('takes no argument', async () => {
    await checkout();

    const positional = await run(['index', 'src']);
    expect(positional.code).toBe(EXIT_OPERATOR);
    expect(positional.out).toBe('');
    const api = await run(['index', '--api', 'src/widget.ts']);
    expect(api.code).toBe(EXIT_OPERATOR);
    expect(api.err).toContain('`--api` is not a `variance index` flag');
  });
});

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
