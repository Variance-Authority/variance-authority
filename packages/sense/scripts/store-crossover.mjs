#!/usr/bin/env node

/**
 * Where reading git's object store beats opening the files, on this machine:
 * the tie `SCAN_CROSSOVER` (`native/src/git_store.rs`) stands for. A first
 * pass on files no read has touched, a warm pass that carries the opening and
 * the tie, each cell a median with its fastest and slowest.
 *
 * ```sh
 * node packages/sense/scripts/store-crossover.mjs --root ~/dev/kibana --json crossover.json
 * ```
 */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, cpus, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { MODULE_EXTENSIONS } from '../dist/read.js';
import { native } from '../dist/addon.js';

const argued = new Map();
for (let at = 2; at < process.argv.length; at += 2) {
  argued.set(process.argv[at].replace(/^--/u, ''), process.argv[at + 1]);
}

const root = resolve(argued.get('root') ?? '.');
/** Each cell's repetitions, the two paths interleaved and their order alternated. */
const repeat = Number(argued.get('repeat') ?? 7);
/** `SCAN_CROSSOVER` in `git_store.rs` for this build and platform; checked below. */
const crossover = Number(argued.get('crossover') ?? 3_000);
const seed = Number(argued.get('seed') ?? 1);
const sizes = (argued.get('sizes') ?? '100,160,300,500,800,1000,2000,3000,5000,10000,20000').split(',');
const firstSizes = (argued.get('first') ?? '160,500,800,2000,3000').split(',').map(Number);
const json = argued.get('json');

// What the issue's method fixes: fsmonitor off, so no daemon answers in git's place.
process.env.GIT_CONFIG_COUNT = '1';
process.env.GIT_CONFIG_KEY_0 = 'core.fsmonitor';
process.env.GIT_CONFIG_VALUE_0 = 'false';

const addon = native();
if (addon === undefined) {
  console.error('no native scanner built — run `node native/build.mjs` first');
  process.exit(1);
}

const cores = availableParallelism();

/**
 * A tree with its listing built, which has read nothing. Every timing is one
 * `GitTree.scanBatch`, the call a scan's wave makes, so the paths differ only in
 * where the bytes come from.
 */
function fresh() {
  const tree = addon.gitTreeFor(root, ['.']);
  if (tree === null) {
    console.error(`${root} is not a git checkout`);
    process.exit(1);
  }
  tree.scanBatch(root, [], undefined, false);
  return tree;
}

function read(tree, files) {
  if (files.length > 0) tree.scanBatch(root, files, undefined, false);
}

function timed(tree, files) {
  const started = process.hrtime.bigint();
  read(tree, files);
  return Number(process.hrtime.bigint() - started) / 1e6;
}

/** Whether `run` opened the object store: opening it asks git for the object format. */
let traces = 0;
const traceDir = mkdtempSync(join(tmpdir(), 'store-crossover-'));
function opens(run) {
  const trace = join(traceDir, `${traces++}.json`);
  process.env.GIT_TRACE2_EVENT = trace;
  try {
    run();
  } finally {
    delete process.env.GIT_TRACE2_EVENT;
  }
  if (!existsSync(trace)) return false;
  return readFileSync(trace, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
    .some((event) => event.event === 'start' && event.argv?.includes('--show-object-format'));
}

/** A permutation fixed by `seed`, so a run can be repeated on the same samples. */
function shuffled(list) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let at = out.length - 1; at > 0; at -= 1) {
    const other = Math.floor(next() * (at + 1));
    [out[at], out[other]] = [out[other], out[at]];
  }
  return out;
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Every arm reads in the same batches, one short of the crossover each, so the
 * three differ only in where the bytes come from and never in how many calls
 * carry them: the disk arm cannot read more in one tree without opening the store.
 */
function batches(files) {
  const out = [];
  for (let at = 0; at < files.length; at += crossover - 1) out.push(files.slice(at, at + crossover - 1));
  return out;
}

/** `files` read on `tree` batch by batch, each batch on its own clock. */
function sliced(tree, files) {
  return batches(files).reduce((ms, batch) => ms + timed(tree, batch), 0);
}

/** Off the disk: each batch on a tree that has read nothing, since one tree reading more would open the store. */
function disk(files) {
  return batches(files).reduce((ms, batch) => ms + timed(fresh(), batch), 0);
}

/**
 * A tree's listing is native memory the collector cannot see, so the trees an
 * attempt leaves are collected between attempts, outside every clock: under
 * `--expose-gc`, which `corpus-sweep.mjs` passes, then a turn of the event loop
 * for their finalizers.
 */
async function settle() {
  globalThis.gc?.();
  await new Promise((done) => setImmediate(done));
}

/**
 * With the store's opening inside the clock: `feed`, read before it, brings the
 * tree to where the first batch reaches the crossover, and the batches after it
 * read from the store that batch opened.
 */
function opening(files, feed) {
  const tree = fresh();
  read(tree, feed.slice(0, crossover - Math.min(files.length, crossover - 1)));
  return sliced(tree, files);
}

const all = fresh()
  .seeds()
  .filter((path) => MODULE_EXTENSIONS.some((end) => path.endsWith(end)));
if (all.length < crossover + Math.max(...firstSizes)) {
  console.error(`${all.length} module files under ${root}: too few to measure a crossover of ${crossover}`);
  process.exit(1);
}
const order = shuffled(all);

// The crossover given must be this build's: one file short must not open the
// store, and the next must. A build that never opens it has nothing to measure.
// The check reads files the first pass then uses as nothing but feed.
const feed = order.slice(0, crossover);
const checked = fresh();
const early = opens(() => read(checked, feed.slice(0, crossover - 1)));
const reached = opens(() => read(checked, feed.slice(crossover - 1)));
if (!early && !reached && !opens(() => read(checked, order.slice(crossover)))) {
  console.log(`a scan never opens the store on ${process.platform} in this build: nothing to measure`);
  process.exit(0);
}
if (early || !reached) {
  console.error(
    early
      ? `the store opened before ${crossover} files: pass this build's \`SCAN_CROSSOVER\` as --crossover`
      : `the store did not open at ${crossover} files: this build opens it at a larger count — pass it as --crossover`,
  );
  process.exit(1);
}
const store = checked;

const head = execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
console.log(`${root} at ${head}`);
console.log(`${all.length} module files; crossover ${crossover}; ${process.platform} ${process.arch}, ${cores} cores, ${cpus()[0]?.model ?? 'unknown'}`);

const row = (cells) => cells.map((cell, at) => String(cell).padStart(at === 0 ? 7 : 24)).join(' ');
const cell = (values) => `${median(values).toFixed(2)} (${Math.min(...values).toFixed(2)}–${Math.max(...values).toFixed(2)})`;
const loaded = (loads) => (Math.max(...loads) > cores ? `  load ${Math.max(...loads).toFixed(1)} > ${cores}` : '');

// The first pass gives each timed read files no read in this run has touched,
// the way a scan reads each file once, so it runs first and takes only as many
// repetitions as there are disjoint samples. A row whose load average passed
// the core count is marked.
const pool = order.slice(crossover);
const firstRepeat = Math.min(repeat, Math.floor(pool.length / (2 * firstSizes.reduce((sum, size) => sum + size, 0))));
const first = [];
console.log(`\nfirst pass: files no read in this run has touched, median of ${firstRepeat} (fastest–slowest), ms\n`);
console.log(row(['files', 'disk', 'store']));
let cursor = 0;
const take = (size) => pool.slice(cursor, (cursor += size));
for (const size of firstSizes) {
  const measured = { size, disk: [], store: [], load: [] };
  for (let attempt = 0; attempt < firstRepeat; attempt += 1) {
    await settle();
    const [toDisk, toStore] = [take(size), take(size)];
    measured.load.push(loadavg()[0]);
    if (attempt % 2 === 0) {
      measured.disk.push(disk(toDisk));
      measured.store.push(sliced(store, toStore));
    } else {
      measured.store.push(sliced(store, toStore));
      measured.disk.push(disk(toDisk));
    }
  }
  if (firstRepeat > 0) console.log(row([size, cell(measured.disk), cell(measured.store)]) + loaded(measured.load));
  first.push(measured);
}

// The warm pass: the same sample both ways, read once each way before the clock.
const warm = [];
console.log(`\nwarm: each sample read once both ways first, median of ${repeat} (fastest–slowest), ms\n`);
console.log(row(['files', 'disk', 'store', 'store, opening']));
for (const asked of sizes) {
  // A size leaves the crossover's worth of files to feed the opening, or its first batch reads from disk.
  const size = Math.min(asked === 'all' ? Infinity : Number(asked), all.length - crossover);
  const measured = { size, disk: [], store: [], opening: [], load: [] };
  for (let attempt = 0; attempt < repeat; attempt += 1) {
    await settle();
    // A different sample each repetition, and its feed from outside it.
    const turn = (attempt * 997) % all.length;
    const rotated = order.slice(turn).concat(order.slice(0, turn));
    const files = rotated.slice(0, size);
    const others = rotated.slice(size);
    disk(files);
    read(store, files);
    measured.load.push(loadavg()[0]);
    const paths = [
      () => measured.disk.push(disk(files)),
      () => measured.store.push(sliced(store, files)),
      () => measured.opening.push(opening(files, others)),
    ];
    for (let step = 0; step < paths.length; step += 1) paths[(step + attempt) % paths.length]();
  }
  console.log(row([size, cell(measured.disk), cell(measured.store), cell(measured.opening)]) + loaded(measured.load));
  warm.push(measured);
}

// The tie, measured: the shortest list whose read with the opening inside the
// clock beats the disk, interpolated between the sizes either side; `none` when
// no size measured does.
let tie = 'none';
for (let at = 0; at < warm.length; at += 1) {
  const gap = median(warm[at].disk) - median(warm[at].opening);
  if (gap <= 0) continue;
  if (at === 0) {
    tie = `at or below ${warm[at].size}`;
  } else {
    const before = warm[at - 1];
    const was = median(before.disk) - median(before.opening);
    tie = String(Math.round(before.size + ((warm[at].size - before.size) * -was) / (gap - was)));
  }
  break;
}
// The tie implied: the opening's cost over what a file saves on the longest list.
const longest = warm[warm.length - 1];
const openCost = median(warm.map((measured) => median(measured.opening) - median(measured.store)));
const saving = (median(longest.disk) - median(longest.store)) / longest.size;
const implied = saving > 0 ? String(Math.round(openCost / saving)) : 'none';

console.log(`\nopening the store: ${openCost.toFixed(2)} ms, the median over sizes of store-with-opening less store`);
console.log(`saving per file on ${longest.size} files: ${(saving * 1000).toFixed(2)} µs`);
console.log(`tie, measured: ${tie}`);
console.log(`tie, implied by the saving: ${implied}`);

if (json !== undefined) {
  writeFileSync(
    json,
    JSON.stringify(
      {
        root,
        head,
        platform: process.platform,
        arch: process.arch,
        cores,
        cpu: cpus()[0]?.model,
        node: process.version,
        modules: all.length,
        crossover,
        repeat,
        firstRepeat,
        first,
        warm,
        openCost,
        saving,
        tie,
        implied,
      },
      null,
      2,
    ),
  );
}
rmSync(traceDir, { recursive: true, force: true });
