// The Rust judge beside the last TypeScript one: equal answers, and the time each takes.
//
//   node packages/png/scripts/judge-bench.mjs
//
// The TypeScript judge is read from the commit before it was deleted, so a
// checkout without that history cannot run this. The pairs are generated: a
// page of text rows with a banner inserted above them and some rows recoloured,
// which the product's own alignment then pairs. Exits 1 when an answer differs.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { cpus, loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DEFAULT_POLICY, STRICT_POLICY } from '@variance-authority/raster';
import { alignRows } from '../dist/align.js';
import * as rust from '../dist/judge.js';

const LAST_TYPESCRIPT = '295e294753';
const WIDTH = 1280;
const HEIGHTS = [800, 8_000, 16_000, 30_000];
const ROUNDS = 9;
const POLICIES = [DEFAULT_POLICY, STRICT_POLICY];

// Inside the package, so the old file's import of raster resolves.
const folder = new URL('../node_modules/.cache/judge-bench/', import.meta.url);
mkdirSync(folder, { recursive: true });
const root = fileURLToPath(new URL('../../..', import.meta.url));
const source = execFileSync('git', ['show', `${LAST_TYPESCRIPT}:packages/png/src/judge.ts`], { cwd: root, encoding: 'utf8' });
writeFileSync(new URL('judge.mjs', folder), stripTypeScriptTypes(source));
const typescript = await import(new URL('judge.mjs', folder).href);
rmSync(folder, { recursive: true });

/** Glyph-like marks with soft edges, 20 px to a line, a gap of 8 under each. */
function page(height) {
  const data = new Uint8Array(WIDTH * height * 4).fill(255);
  let state = 1;
  const next = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 24);
  for (let y = 0; y < height; y += 1) {
    if (y % 28 >= 20) continue;
    for (let x = 80; x < 1200; x += 1) {
      const ink = next();
      if (ink < 150) continue;
      data.fill(255 - ink, (y * WIDTH + x) * 4, (y * WIDTH + x) * 4 + 3);
    }
  }
  return { width: WIDTH, height, data };
}

/** The page with a 48 px banner on top and every ninth line of text in another colour. */
function edited(before) {
  const banner = 48;
  const height = before.height + banner;
  const data = new Uint8Array(WIDTH * height * 4);
  for (let at = 0; at < banner * WIDTH * 4; at += 4) data.set([20, 80, 200, 255], at);
  data.set(before.data, banner * WIDTH * 4);
  for (let y = banner; y < height; y += 1) {
    if (Math.floor((y - banner) / 28) % 9 !== 4) continue;
    for (let at = y * WIDTH * 4; at < (y + 1) * WIDTH * 4; at += 4) data[at] = Math.min(255, data[at] + 60);
  }
  return { width: WIDTH, height, data };
}

const median = (times) => times.toSorted((a, b) => a - b)[times.length >> 1];
const same = (a, b) => (a === undefined ? b === undefined : b !== undefined && Buffer.compare(a, b) === 0);

console.log(`${cpus()[0].model}, load ${loadavg()[0].toFixed(1)}, Node ${process.version}, median of ${ROUNDS}\n`);
console.log('| Height | Draws | TypeScript, ms | Rust, ms | Faster | Answers |');
console.log('|---:|---|---:|---:|---:|---|');
for (const height of HEIGHTS) {
  const before = page(height);
  const after = edited(before);
  const aligned = alignRows(before, after, undefined, DEFAULT_POLICY.threshold);
  if (aligned === undefined) throw new Error(`the ${height} px pair did not align, so this would time another path`);
  for (const [draws, output] of [
    ['mask', { mask: 0 }],
    ['mask and picture', { mask: 0, picture: { policy: 0, diffMask: false } }],
  ]) {
    const times = [[], []];
    let answers = [];
    for (let round = 0; round < ROUNDS; round += 1) {
      answers = [typescript, rust].map(({ judgeRows }, which) => {
        const start = performance.now();
        const judged = judgeRows(before, after, aligned.strips, POLICIES, output);
        times[which].push(performance.now() - start);
        return judged;
      });
    }
    const [old, now] = answers;
    const equal = old.changed.join() === now.changed.join() && same(old.mask, now.mask) && same(old.picture, now.picture);
    if (!equal) process.exitCode = 1;
    if (now.changed[0] === 0) throw new Error('the pair has no difference, so this compares nothing');
    const [was, is] = times.map(median);
    console.log(`| ${height} | ${draws} | ${was.toFixed(1)} | ${is.toFixed(1)} | ${(was / is).toFixed(1)}× | ${equal ? 'equal' : 'DIFFERENT'} |`);
  }
}
