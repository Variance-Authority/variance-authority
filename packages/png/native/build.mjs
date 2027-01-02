/**
 * Compile the judge and the row pairing and write them to `src/judge-module.ts`,
 * as text, so that Node and a browser bundle load the same bytes with nothing
 * to fetch.
 *
 *     node packages/png/native/build.mjs   # after an edit to the crate
 *
 * The module is committed, so an install, a build and a release need no Rust.
 * CI runs this too, and fails when git then sees the committed file changed.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const crate = fileURLToPath(new URL('.', import.meta.url));
const written = fileURLToPath(new URL('../src/judge-module.ts', import.meta.url));

// The variable would take the place of the flags in `.cargo/config.toml`, and the pin that of the toolchain file.
const { RUSTFLAGS: _flags, RUSTUP_TOOLCHAIN: _toolchain, CARGO_TARGET_DIR: _target, ...env } = process.env;
// Where the toolchain carries the library's sources, a panic in them names their folder on this machine.
// Mapped back to the name rustc gives it without them, the bytes are the same on every machine.
const rustc = (...args) => execFileSync('rustc', args, { cwd: crate, env, encoding: 'utf8' });
const commit = /^commit-hash: (.+)$/m.exec(rustc('-vV'))[1];
const library = `${rustc('--print', 'sysroot').trim()}/lib/rustlib/src/rust`;
const remap = `target.wasm32-unknown-unknown.rustflags=["--remap-path-prefix", ${JSON.stringify(`${library}=/rustc/${commit}`)}]`;
execFileSync('cargo', ['build', '--release', '--locked', '--config', remap], { cwd: crate, env, stdio: 'inherit' });

const wasm = readFileSync(new URL('target/wasm32-unknown-unknown/release/variance_png_judge.wasm', import.meta.url));
writeFileSync(
  written,
  `/** \`native/src/lib.rs\`, compiled by \`native/build.mjs\`. Never edited by hand. */
export const JUDGE_MODULE: string =
  '${wasm.toString('base64')}';
`,
);
console.log(`judge: ${wasm.length} bytes`);
