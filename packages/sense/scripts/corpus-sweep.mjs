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
await tee('read-width.txt', node, [join(scripts, 'read-width.mjs'), '--root', root]);
await tee('store-crossover.txt', node, ['--expose-gc', join(scripts, 'store-crossover.mjs'), '--root', root, '--json', join(out, 'store-crossover.json')]);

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
 * Fold `perf script`'s stacks — a line a stack, root first, `_[k]` on a kernel
 * frame, then its samples — and name the kernel functions that hold the most,
 * by self and by inclusive count. perf must be allowed kernel stacks:
 * `kernel.perf_event_paranoid` -1 and `kernel.kptr_restrict` 0.
 */
async function fold(data, width) {
  const stacks = new Map();
  const child = spawn('perf', ['script', '-i', data, '-F', 'comm,ip,sym,dso'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let comm;
  let frames = [];
  const close = () => {
    if (comm !== undefined && frames.length > 0) {
      const key = [comm, ...frames.reverse()].join(';');
      stacks.set(key, (stacks.get(key) ?? 0) + 1);
    }
    comm = undefined;
    frames = [];
  };
  for await (const line of createInterface({ input: child.stdout })) {
    if (line.trim() === '') {
      close();
    } else if (!/^\s/u.test(line)) {
      close();
      comm = line.trim().replaceAll(/\s+/gu, '_');
    } else {
      const frame = /^\s*[0-9a-f]+\s+(.+?)\s+\((.*)\)\s*$/u.exec(line);
      if (frame === null) continue;
      const symbol = frame[1].replace(/\+0x[0-9a-f]+$/u, '');
      frames.push(frame[2].includes('kernel') ? `${symbol}_[k]` : symbol);
    }
  }
  close();
  writeFileSync(join(out, `read-width-${width}.folded`), [...stacks].map(([stack, count]) => `${stack} ${count}`).join('\n') + '\n');

  let total = 0;
  const self = new Map();
  const inclusive = new Map();
  for (const [stack, count] of stacks) {
    total += count;
    const frames = stack.split(';');
    const leaf = frames[frames.length - 1];
    if (leaf.endsWith('_[k]')) self.set(leaf, (self.get(leaf) ?? 0) + count);
    for (const frame of new Set(frames.filter((frame) => frame.endsWith('_[k]')))) {
      inclusive.set(frame, (inclusive.get(frame) ?? 0) + count);
    }
  }
  const kernel = [...self.values()].reduce((sum, count) => sum + count, 0);
  const listed = (counts) =>
    [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, TOP)
      .map(([frame, count]) => `${((count / total) * 100).toFixed(1).padStart(6)}%  ${frame.replace(/_\[k\]$/u, '')}`);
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
