#!/usr/bin/env node

/**
 * What the kernel spends an `open` on, at one reader and at several: holds the
 * read pool at each width as you, samples it with macOS's `spindump` under
 * `sudo`, and counts the share of `open` inside each part of the kernel.
 * `--read` counts kept dumps again.
 *
 * ```sh
 * node packages/sense/scripts/open-profile.mjs --root ~/dev/material-ui --widths 1,8 --seconds 5
 * node packages/sense/scripts/open-profile.mjs --read spin-1.txt spin-8.txt
 * ```
 */

import { execFile, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';

const run = promisify(execFile);
const NO_CAP = 0xffffffff;

/** The parts of the kernel counted, each a frame name or a family of them. */
const PARTS = [
  ['MAC policy check', /^mac_vnode_check_open$/u],
  ['Sandbox evaluation', /^sb_evaluate_internal$/u],
  ['  app-bundle match', /^match_sandcastle_unregistered_appbundle$/u],
  ['  home-directory match', /^sandcastle_match_any_home_directory$/u],
  ['Endpoint Security', /^es::EndpointSecurityEventManager::es_vnode_check_open\b/u],
  ['entitlement checks', /^(AppleMobileFileIntegrity::AMFIEntitlementGetBool|OSEntitlements::matchBool|ubc_cs_blob_get)\b/u],
  ['APFS', /^apfs_/u],
  ['parent directory walk', /^(vnode_getparent|vnode_getname)$/u],
  ['shared lock release', /^lck_rw_unlock_shared$/u],
];
const UNNAMED = 'unnamed leaf frames';
const RUNNING = 'running on a core';

const argued = new Map();
const rest = [];
for (let at = 2; at < process.argv.length; at += 1) {
  const word = process.argv[at];
  if (word === '--read') {
    rest.push(...process.argv.slice(at + 1));
    break;
  } else if (word.startsWith('--')) argued.set(word.slice(2), process.argv[(at += 1)]);
}

if (rest.length > 0) {
  print(await Promise.all(rest.map((path) => count(path))), rest);
} else {
  if (process.platform !== 'darwin') {
    console.error('spindump is macOS’s: this profile is macOS only');
    process.exit(1);
  }
  const root = resolve(argued.get('root') ?? '.');
  const seconds = Number(argued.get('seconds') ?? 5);
  const widths = (argued.get('widths') ?? '1,8').split(',').map(Number);
  const { MODULE_EXTENSIONS } = await import('../dist/read.js');
  const { native } = await import('../dist/addon.js');
  const addon = native();
  if (addon === undefined) throw new Error('no native scanner built — run `node native/build.mjs` first');
  const listed = await run('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 28 });
  const files = listed.stdout.split('\0').filter((path) => MODULE_EXTENSIONS.some((end) => path.endsWith(end)));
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
  print(await Promise.all(paths.map((path) => count(path))), paths);
}

/** Of the samples inside `open`, how many are inside each part, counted once per stack. */
async function count(path) {
  const inside = new Map([...PARTS.map(([name]) => [name, 0]), [UNNAMED, 0], [RUNNING, 0]]);
  let total = 0;
  let open;
  let last;
  const stack = [];
  for await (const line of createInterface({ input: createReadStream(path) })) {
    const frame = /^( *)(\*?)(\d+)\s+(.+?)(?: \+ \d+)? \(/u.exec(line);
    if (frame === null) continue;
    const [, indent, star, samples, name] = frame;
    const depth = indent.length + star.length;
    // The frame before this one was a leaf when this one is not below it.
    if (last !== undefined && depth <= last.depth) {
      if (last.name.startsWith('???')) inside.set(UNNAMED, inside.get(UNNAMED) + last.samples);
      if (last.line.endsWith('(running)')) inside.set(RUNNING, inside.get(RUNNING) + last.samples);
    }
    last = undefined;
    while (stack.length > 0 && stack.at(-1).depth >= depth) stack.pop();
    if (open !== undefined && depth <= open) open = undefined;
    const parts = PARTS.filter(([, pattern]) => pattern.test(name)).map(([part]) => part);
    if (open === undefined && name === '__open') {
      open = depth;
      total += Number(samples);
    } else if (open !== undefined) {
      last = { depth, name, line: line.trimEnd(), samples: Number(samples) };
      for (const part of parts) {
        if (!stack.some((above) => above.parts.includes(part))) inside.set(part, inside.get(part) + Number(samples));
      }
    }
    stack.push({ depth, parts });
  }
  return { total, inside };
}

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
