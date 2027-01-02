// The Rust row pairing beside the last TypeScript one: equal pairings, and the time each takes.
//
//   node packages/png/scripts/pairing-bench.mjs [<before.png>:<after.png> ...]
//
// The TypeScript pairing is read from the commit before it was deleted, so a
// checkout without that history cannot run this. The pairs are the files named,
// or else generated. Then it pairs thousands of small random images, whose rows
// repeat, move, blend and change as a page's do. Exits 1 when a pairing differs.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { cpus, loadavg } from 'node:os';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { DEFAULT_POLICY } from '@variance-authority/raster';
import { ALIGNMENT_LIMIT } from '../dist/align.js';
import * as rust from '../dist/rows.js';
import { edited, page, WIDTH } from './generated.mjs';
import { median } from './median.mjs';

const LAST_TYPESCRIPT = '8a26cce169';
const ROUNDS = 21;
const SMALL_PAIRS = 20_000;

// Inside the package, so the old files' import of raster resolves.
const folder = new URL('../node_modules/.cache/pairing-bench/', import.meta.url);
mkdirSync(folder, { recursive: true });
const root = fileURLToPath(new URL('../../..', import.meta.url));
for (const name of ['rows', 'edit-script', 'in-place', 'straddle', 'judge', 'judge-module']) {
  const source = execFileSync('git', ['show', `${LAST_TYPESCRIPT}:packages/png/src/${name}.ts`], { cwd: root, encoding: 'utf8' });
  writeFileSync(new URL(`${name}.js`, folder), stripTypeScriptTypes(source));
}
writeFileSync(new URL('package.json', folder), '{"type":"module"}');
const typescript = await import(new URL('rows.js', folder).href);
rmSync(folder, { recursive: true });

const read = (file) => {
  const { width, height, data } = PNG.sync.read(readFileSync(file));
  return { width, height, data: new Uint8Array(data) };
};
const paired = ({ pairWords, wordsOf }, before, after, limit) =>
  pairWords(wordsOf(before), wordsOf(after), before.height, after.height, after.width, limit, DEFAULT_POLICY.threshold);
const spelled = (weighed) => JSON.stringify(weighed, (_, value) => (value instanceof Int32Array ? [...value] : value));

/** A crop of a pair, as a caller that pairs the columns of a page separately makes it. */
const column = ({ width, height, data }, from, to) => {
  const cut = new Uint8Array((to - from) * height * 4);
  for (let y = 0; y < height; y += 1) cut.set(data.subarray((y * width + from) * 4, (y * width + to) * 4), y * (to - from) * 4);
  return { width: to - from, height, data: cut };
};
const columns = (pair) => Array.from({ length: 6 }, (_, at) => pair.map((image) => column(image, at * 213, (at + 1) * 213)));

console.log(`${cpus()[0].model}, load ${loadavg()[0].toFixed(1)}, Node ${process.version}, median of ${ROUNDS}\n`);
console.log('| Pair | Size | TypeScript, ms | Rust, ms | Rust / TypeScript | Pairing |');
console.log('|---|---:|---:|---:|---:|---|');
const time = (name, size, pairs) => {
  const times = [[], []];
  let answers = [];
  for (let round = -2; round < ROUNDS; round += 1) {
    answers = [typescript, rust].map((version, which) => {
      const start = performance.now();
      const weighed = pairs.map(([before, after]) => paired(version, before, after, ALIGNMENT_LIMIT));
      if (round >= 0) times[which].push(performance.now() - start);
      return weighed;
    });
  }
  const equal = spelled(answers[0]) === spelled(answers[1]);
  if (!equal) process.exitCode = 1;
  const [was, is] = times.map(median);
  console.log(`| ${name} | ${size} | ${was.toFixed(2)} | ${is.toFixed(2)} | ${(is / was).toFixed(2)} | ${equal ? 'equal' : 'DIFFERENT'} |`);
};
const named = process.argv.slice(2).map((pair) => pair.split(':'));
for (const files of named) {
  const pair = files.map(read);
  time(basename(files[1], '.png'), `${pair[1].width}×${pair[1].height}`, [pair]);
}
for (const height of named.length > 0 ? [] : [400, 800, 8_000, 16_000, 30_000]) {
  const before = page(height);
  const pair = [before, edited(before)];
  time('generated', `${WIDTH}×${height}`, [pair]);
  if (height > 800) continue;
  time('six columns of it', `213×${height}`, columns(pair));
  time('itself, unchanged', `${WIDTH}×${height}`, [[before, before]]);
}

let state = 7;
const below = (limit) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * limit);
};
const pixel = () => [[0, 0, 0, 0], [255, 255, 255, 255], [20, 80, 200, 255], [40, 90, 210, 255], [200, 30, 30, 128], [30, 30, 30, 0]][below(6)];

/** Rows drawn from a few, so that runs repeat. */
function small(width) {
  const kinds = Array.from({ length: 2 + below(12) }, () => Array.from({ length: width }, pixel));
  return Array.from({ length: below(40) }, () => kinds[below(kinds.length)]);
}
/** What a page's edits do to its rows: drop, add, repeat, swap, recolour, and draw a fraction of a row lower. */
function changed(rows, width) {
  const out = rows.map((row) => row);
  for (let edits = below(5); edits > 0; edits -= 1) {
    const at = below(out.length + 1);
    const count = 1 + below(5);
    const some = out.slice(at, at + count);
    const edit = below(6);
    if (edit === 0) out.splice(at, count);
    else if (edit === 1) out.splice(at, 0, ...small(width).slice(0, count));
    else if (edit === 2) out.splice(at, 0, ...some);
    else if (edit === 3) out.splice(at, count, ...small(width).slice(0, count + 1));
    else if (edit === 4) {
      const level = 1 + below(30);
      out.splice(at, count, ...some.map((row) => row.map(([r, g, b, a]) => [Math.max(0, r - level), g, b, a])));
    } else {
      const part = (1 + below(3)) / 4;
      const blend = (high, low) => high.map((a, x) => a.map((value, channel) => Math.round(value * part + low[x][channel] * (1 - part))));
      const moved = some.slice(1).map((row, index) => blend(some[index], row));
      out.splice(at, count, ...some.slice(0, 1), ...moved, ...some.slice(-1));
    }
  }
  return out;
}
const image = (rows, width) => ({ width, height: rows.length, data: Uint8Array.from(rows.flat(2)) });

let different = 0;
for (let pair = 0; pair < SMALL_PAIRS; pair += 1) {
  const width = 1 + below(40);
  const rows = small(width);
  const [before, after] = [image(rows, width), image(changed(rows, width), width)];
  const limit = [ALIGNMENT_LIMIT, 0, 1, 2, 3, 8][below(6)];
  const [was, is] = [typescript, rust].map((version) => spelled(paired(version, before, after, limit)));
  if (was === is) continue;
  different += 1;
  if (different <= 3) console.log(`\npair ${pair}, width ${width}, limit ${limit}\n${was}\n${is}`);
}
if (different > 0) process.exitCode = 1;
console.log(`\n${SMALL_PAIRS} small random pairs: ${different} paired differently.`);
