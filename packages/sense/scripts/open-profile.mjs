#!/usr/bin/env node

/**
 * What the kernel does inside one `open`, at one reader and at several.
 *
 * `read-width.mjs` shows that an `open` costs the kernel more the more threads
 * make one at once. This names what it spends that on. It holds the scanner's
 * read pool at each width over a checkout for a few seconds, samples it with
 * macOS's `spindump`, and counts, of the samples inside `open`, the share that
 * is inside each part of the kernel: the MAC policy check, the Sandbox's
 * evaluation and two of its pattern matches, Endpoint Security, the
 * entitlement checks, APFS, and the walk up to the parent directory.
 *
 * `spindump` samples kernel stacks only as root. It is macOS's, so this is
 * macOS's answer and nobody else's.
 *
 * ```sh
 * sudo "$(command -v node)" packages/sense/scripts/open-profile.mjs --root ~/dev/material-ui
 * node packages/sense/scripts/open-profile.mjs --read spin-1.txt spin-8.txt
 * ```
 *
 * `--widths 1,8` and `--seconds 5` are the defaults. Each width's spindump is
 * kept, and named on the way out, so `--read` can count it again.
 */

import { execFile, spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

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

const argued = new Map();
const rest = [];
for (let at = 2; at < process.argv.length; at += 1) {
  const word = process.argv[at];
  if (word === '--read') {
    rest.push(...process.argv.slice(at + 1));
    break;
  } else if (word.startsWith('--')) argued.set(word.slice(2), process.argv[(at += 1)]);
}

const root = resolve(argued.get('root') ?? '.');
const seconds = Number(argued.get('seconds') ?? 5);

if (argued.has('hold')) {
  await hold(Number(argued.get('hold')), seconds);
} else if (rest.length > 0) {
  print(await Promise.all(rest.map((path) => count(path))), rest);
} else {
  if (process.getuid?.() !== 0) {
    console.error('spindump samples kernel stacks only as root: run this under sudo');
    process.exit(1);
  }
  const widths = (argued.get('widths') ?? '1,8').split(',').map(Number);
  const into = await mkdtemp(join(tmpdir(), 'open-profile-'));
  const paths = [];
  for (const width of widths) paths.push(await sample(width, into));
  print(await Promise.all(paths.map((path) => count(path))), paths);
}

/** Reads every module of the checkout at `width`, again and again, for `seconds`. */
async function hold(width, seconds) {
  const { MODULE_EXTENSIONS } = await import('../dist/read.js');
  const { native } = await import('../dist/addon.js');
  const addon = native();
  if (addon === undefined) throw new Error('no native scanner built — run `node native/build.mjs` first');
  const { stdout } = await run('git', ['ls-files', '-z'], { cwd: root, maxBuffer: 1 << 28 });
  const files = stdout.split('\0').filter((path) => MODULE_EXTENSIONS.some((end) => path.endsWith(end)));
  addon.readBatch(root, files, 0xffffffff, false, 6);
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    addon.readBatch(root, files, 0xffffffff, false, width);
  }
}

/** Holds the pool at `width` in a child, and spindumps it once it is warm. */
async function sample(width, into) {
  const path = join(into, `spin-${width}.txt`);
  const child = spawn(
    process.execPath,
    [fileURLToPath(import.meta.url), '--root', root, '--hold', String(width), '--seconds', String(seconds + 3)],
    { stdio: 'inherit' },
  );
  const done = new Promise((settle) => child.once('exit', settle));
  await new Promise((settle) => setTimeout(settle, 2000));
  await run('spindump', [String(child.pid), String(seconds), '1', '-o', path, '-onlyTarget', '-noProcessingWhileSampling']);
  await done;
  return path;
}

/** Of the samples inside `open`, how many are inside each part, counted once per stack. */
async function count(path) {
  const inside = new Map(PARTS.map(([name]) => [name, 0]));
  let total = 0;
  let open;
  const stack = [];
  for await (const line of createInterface({ input: createReadStream(path) })) {
    const frame = /^( *)\*?(\d+)\s+(.+?)(?: \+ \d+)? \(/u.exec(line);
    if (frame === null) continue;
    const [, indent, samples, name] = frame;
    while (stack.length > 0 && stack.at(-1).depth >= indent.length) stack.pop();
    if (open !== undefined && indent.length <= open) open = undefined;
    const parts = PARTS.filter(([, pattern]) => pattern.test(name)).map(([part]) => part);
    if (open === undefined && name === '__open') {
      open = indent.length;
      total += Number(samples);
    } else if (open !== undefined) {
      for (const part of parts) {
        if (!stack.some((above) => above.parts.includes(part))) inside.set(part, inside.get(part) + Number(samples));
      }
    }
    stack.push({ depth: indent.length, parts });
  }
  return { total, inside };
}

function print(counts, paths) {
  console.log(['inside open'.padEnd(24), ...paths.map((path) => path.split('/').at(-1).padStart(14))].join(''));
  console.log(['samples'.padEnd(24), ...counts.map(({ total }) => String(total).padStart(14))].join(''));
  for (const [part] of PARTS) {
    console.log(
      [
        part.padEnd(24),
        ...counts.map(({ total, inside }) => `${((100 * inside.get(part)) / Math.max(total, 1)).toFixed(1)}%`.padStart(14)),
      ].join(''),
    );
  }
}
