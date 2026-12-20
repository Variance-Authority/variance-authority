#!/usr/bin/env node

/**
 * Build the crates this package ships the way a project that installed it does.
 *
 * `native/instrument` and `native/read` reach a Rust project as Cargo path
 * dependencies into `node_modules`, with nothing of this repository around
 * them: no workspace, and no sibling that is not shipped too. `cargo test` here
 * compiles them as members of the addon's workspace, which is a different
 * build, so this lays their tracked files out where an install puts them, under
 * a consumer crate of its own for each, and runs that consumer once.
 * `tools/native-packages.check.ts` holds the other half: what is tracked here
 * is what is packed.
 *
 * The addon's lockfile is copied in as the consumer's, so a crate resolves to
 * the versions this repository builds — the parser is pinned exactly in each
 * manifest, so a project's own resolution differs only below it — and the run
 * needs no registry it has not already fetched; the consumer shares `target/`
 * with the addon's release build for the same reason.
 */

import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cargo = process.env['CARGO'] ?? 'cargo';
const SHIPPED = ['instrument', 'read'];

/** Run `main` in a project that depends on the shipped crate `name` at `folder`, and hold what it prints to `expected`. */
function consume(folder, name, main, expected) {
  const consumer = mkdtempSync(join(tmpdir(), 'sense-consumer-'));
  try {
    const native = join(consumer, 'node_modules', '@variance-authority', 'sense', 'native');
    const tracked = spawnSync('git', ['ls-files', '-z', '--', ...SHIPPED], { cwd: here, encoding: 'utf8' });
    if (tracked.status !== 0) throw new Error(`git ls-files failed: ${tracked.stderr}`);
    for (const file of tracked.stdout.split('\0').filter(Boolean)) {
      const to = join(native, file);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(here, file), to);
    }

    writeFileSync(
      join(consumer, 'Cargo.toml'),
      [
        '[package]',
        'name = "consumer"',
        'version = "0.0.0"',
        'edition = "2021"',
        'publish = false',
        '',
        '[dependencies]',
        `${name} = { path = "node_modules/@variance-authority/sense/native/${folder}" }`,
        '',
      ].join('\n'),
    );
    copyFileSync(join(here, 'Cargo.lock'), join(consumer, 'Cargo.lock'));
    mkdirSync(join(consumer, 'src'));
    writeFileSync(join(consumer, 'src', 'main.rs'), main.join('\n'));

    const options = {
      cwd: consumer,
      encoding: 'utf8',
      env: { ...process.env, CARGO_TARGET_DIR: join(here, 'target') },
      stdio: ['ignore', 'pipe', 'inherit'],
    };
    const run = spawnSync(cargo, ['run', '--release', '--quiet'], options);
    if (run.status !== 0) throw new Error(`the consumer of ${name} did not build or run (exit ${run.status})`);
    const missed = expected(run.stdout).filter(([held]) => !held);
    if (missed.length > 0) {
      throw new Error(`the consumer of ${name} ran, and wrote:\n${run.stdout}\nexpected ${missed.map(([, what]) => what).join('; ')}`);
    }

    const tree = spawnSync(cargo, ['tree', '--edges', 'normal,build', '--prefix', 'none', '--format', '{p}'], options);
    if (tree.status !== 0) throw new Error(`cargo tree failed for the consumer of ${name} (exit ${tree.status})`);
    const napi = tree.stdout.split('\n').filter((line) => line.startsWith('napi'));
    if (napi.length > 0) throw new Error(`${name} brings Node's bindings with it: ${[...new Set(napi)].join(', ')}`);
    console.log(`sense: ${name} builds and runs as a path dependency in node_modules`);
  } finally {
    rmSync(consumer, { recursive: true, force: true });
  }
}

consume(
  'instrument',
  'variance-sense-instrument',
  [
    'use variance_sense_instrument::{instrument, module_id, recipe, Mode};',
    '',
    'fn main() {',
    '    let source = "export function f(x) {\\n  if (x) return 1;\\n  return 0;\\n}\\n";',
    '    let id = module_id("src/f.ts", source);',
    '    let out = instrument(source, "src/f.ts", &id, Mode::Presence).expect("it parses");',
    '    println!("{}", recipe(Mode::Presence));',
    '    println!("{}", out.regions);',
    '    print!("{}", out.code);',
    '}',
    '',
  ],
  (stdout) => {
    const [recipe, regions, ...code] = stdout.split('\n');
    // The module's text ends in a newline, so the last element is the empty rest after it.
    const lines = code.length - 1;
    return [
      [recipe?.startsWith('sense:instrument/presence-v6+'), `a recipe under presence, not ${recipe}`],
      [regions === '5', `5 regions (the module, f, both arms and what follows), not ${regions}`],
      [lines === 4 && code.at(-1) === '', `the module's 4 lines and nothing after, not ${lines}`],
      [code[0]?.includes('.r("src/f.ts@'), 'the header reporting under the module id'],
    ];
  },
);

consume(
  'read',
  'variance-sense-read',
  [
    'use variance_sense_read::read_source;',
    '',
    'fn main() {',
    '    for (file, source) in [',
    '        ("src/cart.ts", "import { tax } from \'./tax\';\\n\\nexport function total(x: number) {\\n  return x + tax(x);\\n}\\n"),',
    '        ("src/cart.py", "from shop.tax import tax\\n\\ndef total(x):\\n    return x + tax(x)\\n"),',
    '    ] {',
    '        let read = read_source(file, source).expect("a language it reads");',
    '        for symbol in &read.symbols {',
    '            let signature = symbol.signature.as_ref().and_then(|span| span.text.as_deref()).unwrap_or_default();',
    '            println!("{file} {} {} {}-{} [{signature}]", symbol.kind, symbol.name, symbol.line, symbol.end_line);',
    '        }',
    '        for request in &read.requests {',
    '            println!("{file} asks for {}", request.value);',
    '        }',
    '    }',
    '    println!("{}", read_source("notes.txt", "").is_none());',
    '}',
    '',
  ],
  (stdout) => {
    const lines = stdout.split('\n');
    return [
      'src/cart.ts function total 3-5 [function total(x: number) ]',
      'src/cart.ts asks for ./tax',
      'src/cart.py function total 3-4 [def total(x)]',
      'src/cart.py asks for shop.tax',
      'true',
    ].map((line) => [lines.includes(line), `the line \`${line}\``]);
  },
);
