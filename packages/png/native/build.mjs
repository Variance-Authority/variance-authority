/**
 * Compile the judge and write it to `src/judge-module.ts`, as text, so that
 * Node and a browser bundle load the same bytes with nothing to fetch.
 *
 *     node packages/png/native/build.mjs           # after an edit to the crate
 *     node packages/png/native/build.mjs --check   # CI: the committed module is this source, compiled
 *
 * The module is committed, so an install, a build and a release need no Rust.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const crate = fileURLToPath(new URL('.', import.meta.url));
const written = fileURLToPath(new URL('../src/judge-module.ts', import.meta.url));

// The variable would take the place of the flags in `.cargo/config.toml`, and the pin that of the toolchain file.
const { RUSTFLAGS: _flags, RUSTUP_TOOLCHAIN: _toolchain, CARGO_TARGET_DIR: _target, ...env } = process.env;
execFileSync('cargo', ['build', '--release', '--locked'], { cwd: crate, env, stdio: 'inherit' });

const wasm = readFileSync(new URL('target/wasm32-unknown-unknown/release/variance_png_judge.wasm', import.meta.url));
const source = `/** \`native/src/lib.rs\`, compiled by \`native/build.mjs\`. Never edited by hand. */
export const JUDGE_MODULE: string =
  '${wasm.toString('base64')}';
`;

if (!process.argv.includes('--check')) {
  writeFileSync(written, source);
  console.log(`judge: ${wasm.length} bytes`);
} else if (readFileSync(written, 'utf8') !== source) {
  console.error('packages/png/src/judge-module.ts is not native/src/lib.rs compiled. Run: node packages/png/native/build.mjs');
  process.exitCode = 1;
}
