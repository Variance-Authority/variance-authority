// A whole comparison, from two PNG files to a verdict, beside three other tools.
//
//   npm i --ignore-scripts pixelmatch@8.0.0 odiff-bin@4.5.1 @argos-ci/iris@1.3.0   # in a folder of its own
//   node packages/png/scripts/rivals-bench.mjs <that folder> <before.png>:<after.png> ...
//
// Each time is the median of nine rounds, or of `ROUNDS` when it is set.
//
// The tools are not dependencies of this repository. Each runs with its own
// defaults, except that odiff is asked to forgive anti-aliasing as the others
// do. odiff's server always writes its picture, so it has no row in the first
// table. The counts are not meant to agree: the tools forgive different things,
// and iris and variance follow content that moved. Only `pixelmatch 7` and
// `variance, as pixelmatch 7` answer one question, and the run fails if their
// counts differ.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import pixelmatch7 from 'pixelmatch';
import { PNG } from 'pngjs';
import { DEFAULT_POLICY, STRICT_POLICY } from '@variance-authority/raster';
import { comparePixels, diffImage, pngjsDecoder } from '../dist/index.js';
import { alignRows } from '../dist/align.js';
import { padTo } from '../dist/images.js';
import { judgeRows } from '../dist/judge.js';
import { sharpDecoder } from '../../png-sharp/dist/index.js';
import { median } from '../../../tools/median.mjs';

const ROUNDS = Number(process.env.ROUNDS ?? 9);
const [folder, ...pairs] = process.argv.slice(2);
if (folder === undefined || pairs.length === 0) throw new Error('usage: rivals-bench.mjs <folder> <before.png>:<after.png> ...');

const from = createRequire(pathToFileURL(join(resolve(folder), 'package.json')));
const load = (name) => import(pathToFileURL(from.resolve(name)).href);
const { default: pixelmatch } = await load('pixelmatch');
const { ODiffServer } = (await load('odiff-bin')).default;
const irisModule = await load('@argos-ci/iris');
const iris = irisModule.default ?? irisModule;
const odiff = new ODiffServer();
const out = mkdtempSync(join(tmpdir(), 'rivals-'));
const written = join(out, 'diff.png');

const read = (files) => files.map((file) => PNG.sync.read(readFileSync(file)));
const padded = ([was, now]) => {
  const [width, height] = [Math.max(was.width, now.width), Math.max(was.height, now.height)];
  return [padTo(was, width, height), padTo(now, width, height)];
};
const matched = (files, picture) => {
  const [was, now] = padded(read(files));
  const { width, height } = was;
  const diff = picture ? new PNG({ width, height }) : undefined;
  const changed = pixelmatch(was.data, now.data, diff?.data ?? null, width, height);
  if (diff !== undefined) writeFileSync(written, PNG.sync.write(diff));
  return changed;
};
const verdict = (decoder) => async (files) => {
  const [was, now] = await Promise.all(files.map((file) => decoder.decode(readFileSync(file))));
  return comparePixels(was, now).changed[DEFAULT_POLICY.id];
};
const drawn = (decoder) => async ([before, after]) =>
  writeFileSync(written, await diffImage(readFileSync(before), readFileSync(after), DEFAULT_POLICY, decoder));
const matchLoop = (match) => ({ padded: [was, now] }) => match(was.data, now.data, null, was.width, was.height);
const judgeLoop = (...policies) => ({ padded: [was, now] }) => judgeRows(was, now, undefined, policies, { mask: 0 }).changed[0];

/** Each tool returns how many pixels it called changed, where it says. */
const TABLES = [
  ['From two files to a count', (files) => files, {
    pixelmatch: (files) => matched(files, false),
    'iris, moves off': async ([before, after]) => (await iris.diff(before, after, { shifts: false })).diffPixels,
    iris: async ([before, after]) => (await iris.diff(before, after)).diffPixels,
    'variance, pngjs': verdict(pngjsDecoder),
    'variance, sharp': verdict(sharpDecoder),
  }],
  ['From two files to a picture on disk', (files) => files, {
    pixelmatch: (files) => matched(files, true),
    odiff: async ([before, after]) => (await odiff.compare(before, after, written, { antialiasing: true })).diffCount ?? 0,
    'iris, moves off': async ([before, after]) => (await iris.diff(before, after, { output: written, shifts: false })).diffPixels,
    iris: async ([before, after]) => (await iris.diff(before, after, { output: written })).diffPixels,
    'variance, pngjs': drawn(pngjsDecoder),
    'variance, sharp': drawn(sharpDecoder),
  }],
  ['Decoded pixels, rows compared in place', (files) => ({ plain: read(files), padded: padded(read(files)) }), {
    'pixelmatch 8': matchLoop(pixelmatch),
    'pixelmatch 7': matchLoop(pixelmatch7),
    'variance, as pixelmatch 7': judgeLoop({ id: 'same', threshold: 0.1, includeAA: false }),
    'variance, its two policies': judgeLoop(DEFAULT_POLICY, STRICT_POLICY),
    'variance, pairing rows': ({ plain: [was, now] }) => void alignRows(was, now, undefined, DEFAULT_POLICY.threshold),
  }],
];


console.log(`${cpus()[0].model}, load ${loadavg()[0].toFixed(1)}, Node ${process.version}, median of ${ROUNDS}`);
console.log(['pixelmatch', 'odiff-bin', '@argos-ci/iris'].map((name) => {
  const { version } = JSON.parse(readFileSync(join(resolve(folder), 'node_modules', name, 'package.json'), 'utf8'));
  return `${name} ${version}`;
}).join(', '));

for (const [title, load, tools] of TABLES) {
  console.log(`\n${title}: ms (pixels changed)\n`);
  console.log(`| Pair | Height | ${Object.keys(tools).join(' | ')} |`);
  console.log(`|---|---:|${'---:|'.repeat(Object.keys(tools).length)}`);
  for (const pair of pairs) {
    const files = pair.split(':').map((file) => resolve(file));
    const given = load(files);
    const times = Object.keys(tools).map(() => []);
    const changed = [];
    // In turn rather than in blocks, so a busy moment falls on every tool.
    for (let round = -1; round < ROUNDS; round += 1) {
      for (const [index, run] of Object.values(tools).entries()) {
        const start = performance.now();
        changed[index] = await run(given);
        if (round >= 0) times[index].push(performance.now() - start);
      }
    }
    const [seven, same] = ['pixelmatch 7', 'variance, as pixelmatch 7'].map((name) => changed[Object.keys(tools).indexOf(name)]);
    if (seven !== same) throw new Error(`${pair}: pixelmatch 7 counts ${seven} and variance ${same}`);
    const { height } = PNG.sync.read(readFileSync(files[1]));
    const cells = times.map((each, index) => median(each).toFixed(1) + (changed[index] === undefined ? '' : ` (${changed[index]})`));
    console.log(`| ${basename(files[1], '.png')} | ${height} | ${cells.join(' | ')} |`);
  }
}
// It warns that its server died when the server is stopped.
console.warn = () => {};
odiff.stop();
rmSync(out, { recursive: true });
