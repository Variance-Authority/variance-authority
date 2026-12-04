#!/usr/bin/env node

/**
 * `read-width.mjs` and `store-crossover.mjs` on a pinned corpus, on this
 * machine: what `.github/workflows/open-cost.yml` runs on hosted runners. With
 * `--profile true`, on Linux, it records the read-width sweep at one and eight
 * readers under `perf record -g` and folds the stacks.
 *
 * ```sh
 * node packages/sense/scripts/corpus-sweep.mjs --corpus kibana --work /tmp/corpora --out /tmp/out
 * ```
 */

import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus, platform, release, totalmem } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { foldStacks, kernelShares } from './perf-shares.mjs';

/**
 * The corpora `docs/performance.md` measures, at its commits, cloned one commit
 * deep: the store reads blobs, and one pack holds them all.
 */
const CORPORA = {
  'material-ui': { url: 'https://github.com/mui/material-ui.git', commit: '8f19b1009bcf46699ddcaaecfb0c42e51ee15ac9' },
  kibana: { url: 'https://github.com/elastic/kibana.git', commit: 'df0daaddccbbc61beee7e9dcfeb6f2e4925924c6' },
};
/** The widths a profile compares: one reader, and past the macOS ceiling. */
const PROFILED = [1, 8];
/** How many kernel functions a profile's summary names. */
const TOP = 25;

const argued = new Map();
for (let at = 2; at < process.argv.length; at += 2) {
  argued.set(process.argv[at].replace(/^--/u, ''), process.argv[at + 1]);
}
const name = argued.get('corpus');
const corpus = CORPORA[name];
if (corpus === undefined) {
  console.error(`--corpus is one of ${Object.keys(CORPORA).join(', ')}`);
  process.exit(1);
}
const work = resolve(argued.get('work') ?? '.corpora');
const out = resolve(argued.get('out') ?? 'corpus-sweep');
const profile = argued.get('profile') === 'true';
const scripts = dirname(fileURLToPath(import.meta.url));
const root = join(work, name);
mkdirSync(out, { recursive: true });

const git = (...args) => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 2 ** 30 });
if (!existsSync(join(root, '.git'))) {
  mkdirSync(root, { recursive: true });
  git('init', '--quiet');
  git('remote', 'add', 'origin', corpus.url);
  git('fetch', '--quiet', '--depth', '1', 'origin', corpus.commit);
  git('-c', 'advice.detachedHead=false', 'checkout', '--quiet', 'FETCH_HEAD');
}
// A reused checkout must be the pinned commit and nothing else: a changed or
// untracked file is read from disk on the store's arm too.
const head = git('rev-parse', 'HEAD').trim();
const dirty = git('status', '--porcelain', '--untracked-files=normal').trim() !== '';
if (head !== corpus.commit || dirty) {
  console.error(`${root} is ${dirty ? 'dirty' : `at ${head}`}, not ${name}'s pinned ${corpus.commit}: give --work a clean directory`);
  process.exit(1);
}

/** Run `command` with its output both shown and written to `file`. */
function tee(file, command, args) {
  return new Promise((done, failed) => {
    const sink = createWriteStream(join(out, file));
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'inherit'] });
    child.stdout.on('data', (chunk) => {
      process.stdout.write(chunk);
      sink.write(chunk);
    });
    child.on('error', failed);
    child.on('close', (code) => sink.end(() => (code === 0 ? done() : failed(new Error(`${command} ${args.join(' ')} exited ${code}`)))));
  });
}

const where = (() => {
  try {
    return platform() === 'linux'
      ? execFileSync('findmnt', ['-n', '-o', 'SOURCE,FSTYPE,OPTIONS', '--target', root], { encoding: 'utf8' }).trim()
      : execFileSync('df', ['-P', root], { encoding: 'utf8' }).trim().split('\n').pop();
  } catch {
    return 'unknown';
  }
})();
writeFileSync(
  join(out, 'machine.txt'),
  [
    `corpus: ${name} at ${corpus.commit}`,
    `tracked paths: ${git('ls-files').split('\n').filter(Boolean).length}`,
    `os: ${platform()} ${release()} ${process.arch}`,
    `cpu: ${cpus()[0]?.model ?? 'unknown'}, ${availableParallelism()} cores`,
    `memory: ${(totalmem() / 2 ** 30).toFixed(1)} GiB`,
    `node: ${process.version}`,
    `filesystem: ${where}`,
    '',
  ].join('\n'),
);

const node = process.execPath;
// The crossover first: its first pass wants files no read in this job has touched, and the width sweep reads them all.
await tee('store-crossover.txt', node, ['--expose-gc', join(scripts, 'store-crossover.mjs'), '--root', root, '--json', join(out, 'store-crossover.json')]);
await tee('read-width.txt', node, [join(scripts, 'read-width.mjs'), '--root', root]);

if (profile) {
  for (const width of PROFILED) {
    const data = join(out, `read-width-${width}.perf.data`);
    await tee(`read-width-${width}.txt`, 'perf', [
      'record', '-g', '--quiet', '-o', data, '--',
      node, join(scripts, 'read-width.mjs'), '--root', root, '--widths', String(width), '--repeat', '1',
    ]);
    await fold(data, width);
  }
}

/**
 * Fold `perf script`'s stacks and name the kernel functions that hold the most,
 * by self and by inclusive count, with `perf-shares.mjs`. perf must be allowed
 * kernel stacks: `kernel.perf_event_paranoid` -1 and `kernel.kptr_restrict` 0.
 */
async function fold(data, width) {
  const child = spawn('perf', ['script', '-i', data, '-F', 'comm,ip,sym,dso'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise((done, failed) => {
    child.on('error', failed);
    child.on('close', (code) => (code === 0 ? done() : failed(new Error(`perf script -i ${data} exited ${code}`))));
  });
  const [stacks] = await Promise.all([foldStacks(createInterface({ input: child.stdout })), exited]);
  if (stacks.size === 0) throw new Error(`perf script -i ${data} printed no stacks`);
  writeFileSync(join(out, `read-width-${width}.folded`), [...stacks].map(([stack, count]) => `${stack} ${count}`).join('\n') + '\n');

  const { total, kernel, self, inclusive } = kernelShares(stacks);
  const listed = (counts) =>
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, TOP)
      .map(([frame, count]) => `${((count / total) * 100).toFixed(1).padStart(6)}%  ${frame}`);
  const summary = [
    `${width} readers: ${total} samples, ${((kernel / total) * 100).toFixed(1)}% in the kernel`,
    '',
    'kernel functions by self samples, of all samples',
    ...listed(self),
    '',
    'kernel functions by inclusive samples, of all samples',
    ...listed(inclusive),
    '',
  ].join('\n');
  writeFileSync(join(out, `read-width-${width}.top.txt`), summary);
  process.stdout.write(summary);
}
