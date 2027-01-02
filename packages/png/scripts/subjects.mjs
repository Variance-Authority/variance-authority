import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

/** What `entry` of `packages/png/src` exported at `commit`, before Rust replaced it. `names` are the files it loads, itself included. */
export async function typescriptAt(commit, entry, names) {
  // Inside the package, so the old files' import of raster resolves.
  const folder = new URL(`../node_modules/.cache/${entry}-at-${commit}/`, import.meta.url);
  const cwd = fileURLToPath(new URL('../../..', import.meta.url));
  mkdirSync(folder, { recursive: true });
  for (const name of names) {
    const source = execFileSync('git', ['show', `${commit}:packages/png/src/${name}.ts`], { cwd, encoding: 'utf8' });
    writeFileSync(new URL(`${name}.js`, folder), stripTypeScriptTypes(source));
  }
  writeFileSync(new URL('package.json', folder), '{"type":"module"}');
  const loaded = await import(new URL(`${entry}.js`, folder).href);
  rmSync(folder, { recursive: true });
  return loaded;
}

/** As plain bytes: on the `Buffer` pngjs returns, the TypeScript judge takes up to half as long again. */
export function read(file) {
  const { width, height, data } = PNG.sync.read(readFileSync(file));
  return { width, height, data: new Uint8Array(data) };
}

/** The width every generated page has. */
export const WIDTH = 1280;

/** Glyph-like marks with soft edges, 20 px to a line, a gap of 8 under each. */
export function page(height) {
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
export function edited(before) {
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
