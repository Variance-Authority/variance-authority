#!/usr/bin/env node

/**
 * What the kernel spends an `open` on, at one reader and at several: holds the
 * read pool at each width as you, samples it with macOS's `spindump` under
 * `sudo`, and counts the share of `open` inside each part of the kernel. Each
 * dump is kept, in the directory it prints, and named in the header of its column.
 *
 * ```sh
 * node packages/sense/scripts/open-profile.mjs --root ~/dev/material-ui --widths 1,8 --seconds 5
 * ```
 */

import { execFileSync, spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { native } from '../dist/addon.js';
import { MODULE_EXTENSIONS } from '../dist/read.js';
import { PARTS, RUNNING, UNNAMED, sharesOfOpen } from './open-shares.mjs';

const NO_CAP = 0xffffffff;

const argued = new Map();
for (let at = 2; at < process.argv.length; at += 2) {
  argued.set(process.argv[at].replace(/^--/u, ''), process.argv[at + 1]);
}

if (process.platform !== 'darwin') {
  console.error('spindump is macOS’s: this profile is macOS only');
  process.exit(1);
}
const root = resolve(argued.get('root') ?? '.');
const seconds = Number(argued.get('seconds') ?? 5);
const widths = (argued.get('widths') ?? '1,8').split(',').map(Number);
const addon = native();
if (addon === undefined) throw new Error('no native scanner built — run `node native/build.mjs` first');
const files = execFileSync('git', ['ls-files', '-z', '--', ...MODULE_EXTENSIONS.map((end) => `*${end}`)], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
  .split('\0')
  .filter((file) => file !== '' && existsSync(join(root, file)));
// Only the sampler is root: the policy an `open` is checked against depends on who makes it.
await new Promise((settle) => spawn('sudo', ['-v'], { stdio: 'inherit' }).once('exit', settle));
const into = await mkdtemp(join(tmpdir(), 'open-profile-'));
const paths = [];
for (const width of widths) {
  addon.readBatch(root, files, NO_CAP, false, width);
  const path = join(into, `spin-${width}.txt`);
  // Sampling starts once the warm pass has returned; the loop below blocks this
  // thread, so the sampler is waited for only after it.
  const sampler = spawn('sudo', ['-n', 'spindump', String(process.pid), String(seconds), '1', '-o', path, '-onlyTarget', '-noProcessingWhileSampling'], { stdio: 'ignore' });
  const sampled = new Promise((settle) => sampler.once('exit', settle));
  for (const end = Date.now() + (seconds + 1) * 1000; Date.now() < end; ) {
    addon.readBatch(root, files, NO_CAP, false, width);
  }
  await sampled;
  paths.push(path);
}
const counts = await Promise.all(paths.map((path) => sharesOfOpen(createInterface({ input: createReadStream(path) }))));
console.log(`dumps kept in ${into}`);
print(counts, paths);

function print(counts, paths) {
  console.log(['inside open'.padEnd(24), ...paths.map((path) => path.split('/').at(-1).padStart(14))].join(''));
  console.log(['samples'.padEnd(24), ...counts.map(({ total }) => String(total).padStart(14))].join(''));
  for (const part of [...PARTS.map(([name]) => name), UNNAMED, RUNNING]) {
    console.log(
      [
        part.padEnd(24),
        ...counts.map(({ total, inside }) => `${((100 * inside.get(part)) / Math.max(total, 1)).toFixed(1)}%`.padStart(14)),
      ].join(''),
    );
  }
}
