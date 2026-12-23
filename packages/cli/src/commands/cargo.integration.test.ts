import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { run } from './ask-packages.fixture.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';

// #1625: a Cargo suite recorded by `variance cargo` is the record `covering` reads.
const crate = join(repository, 'packages/sense/test/fixtures/cargo-crate');

/** The fixture crate's files, by their path inside it. */
async function crateFiles(): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const path of await readdir(crate, { recursive: true, withFileTypes: true })) {
    if (!path.isFile()) continue;
    const at = join(path.parentPath, path.name);
    files[relative(crate, at)] = await readFile(at, 'utf8');
  }
  return files;
}

describe('`variance cargo` on a crate that declares one suite', () => {
  const cwd = process.cwd();
  const previous = { cache: process.env['VARIANCE_AUTHORITY_CACHE'], target: process.env['CARGO_TARGET_DIR'] };
  let root: string;
  let cache: string;
  let recorded: number;

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-cargo-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    process.env['CARGO_TARGET_DIR'] = join(cache, 'target');
    root = await committedCheckout('variance-cargo-', {
      ...(await crateFiles()),
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
    });
    process.chdir(root);
    recorded = (await run(['cargo'])).code;
  }, 240_000);

  afterAll(async () => {
    process.chdir(cwd);
    for (const [name, value] of [['VARIANCE_AUTHORITY_CACHE', previous.cache], ['CARGO_TARGET_DIR', previous.target]] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    await Promise.all([cache, root].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('passes when every test does', () => {
    expect(recorded).toBe(EXIT_CLEAN);
  });

  it.each([
    ['a named suite without config', undefined, ['--suite', 'rust-unit'], 'the suite "rust-unit" is named, and the root variance.config.json declares no suites'],
    ['an undeclared name', { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } }, ['--suite', 'rust-unit'], 'the suite "rust-unit" is not declared'],
    ['no name among several suites', { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } }, [], 'none is named'],
    ['an invalid kind', { unit: { kind: 'nope' } }, ['--suite', 'unit'], '"suites.unit" must be'],
  ] as const)('reports %s as a configuration error', async (_title, suites, flags, diagnostic) => {
    const checkout = await committedCheckout('variance-cargo-suite-', {
      ...(await crateFiles()),
      ...(suites === undefined ? {} : { 'variance.config.json': JSON.stringify({ suites }) }),
    });
    process.chdir(checkout);
    try {
      const { code, err } = await run(['cargo', ...flags, '--', '--offline', '--locked', '--lib']);
      expect(code).toBe(EXIT_OPERATOR);
      expect(err).toContain(diagnostic);
      expect(err).not.toMatch(/variance failed in a way it does not have a code for|^\s+at /mu);
    } finally {
      process.chdir(root);
      await rm(checkout, { recursive: true, force: true });
    }
  });

  it('records an unnamed suite without a config', async () => {
    const checkout = await committedCheckout('variance-cargo-unnamed-', await crateFiles());
    process.chdir(checkout);
    try {
      expect((await run(['cargo', '--', '--offline', '--locked', '--lib'])).code).toBe(EXIT_CLEAN);
      const { code, out } = await run(['covering', '--file', 'src/lib.rs', '--line', '1']);
      expect(code).toBe(EXIT_CLEAN);
      expect(out).toContain('tests::adds');
    } finally {
      process.chdir(root);
      await rm(checkout, { recursive: true, force: true });
    }
  }, 120_000);

  it('reports the recorded Rust case with a plain Cargo replay when break planning is unavailable', async () => {
    expect(recorded).toBe(EXIT_CLEAN);
    const args = ['proves', '--file', 'src/lib.rs', '--name', 'tests::adds', '--source', 'src/lib.rs', '--function', 'add'];
    const cargoCommands = [
      ['cargo', 'test', 'tests::adds', '--', '--exact'],
      ['cargo', '--locked', 'test', '--lib'],
      ['variance', 'cargo', '--suite', 'unit', '--', '--lib'],
    ];
    for (const command of cargoCommands) {
      const { code, out, err } = await run([...args, '--', ...command]);
      expect([code, err]).toEqual([EXIT_CLEAN, '']);
      expect(out).toContain('not broken: Rust break planning is unavailable');
      expect(out).toContain('not judged: tests::adds');
      expect(out).toContain('Select its Cargo package and libtest target, such as `--lib` or `--test <target>`.');
      expect(out).toContain('Pass the recorded case name before `-- --exact`.');
    }

    const otherRunner = await run([...args, '--', process.execPath, '-e', 'process.exit(8)']);
    expect([otherRunner.code, otherRunner.err]).toEqual([EXIT_CLEAN, '']);
    expect(otherRunner.out).toContain('not broken: Rust break planning is unavailable');
    expect(otherRunner.out).toContain('Replay the edited source with the original test runner and select the recorded case.');
    expect(otherRunner.out).toContain('For a Cargo libtest case, use plain `cargo test`.');

    const all = await run(['proves', '--file', 'src/lib.rs', '--source', 'src/lib.rs', '--function', 'add', '--', 'cargo', 'test']);
    expect([all.code, all.err]).toEqual([EXIT_CLEAN, '']);
    expect(all.out).toContain('0 runs');
    const region = all.out.split('\n').find((line) => line.includes('function add'));
    expect(region).toContain('not broken: Rust break planning is unavailable');
    expect(region).toMatch(/not judged:.*tests::adds/);
    expect(region).toMatch(/not judged:.*tests::muls/);
    expect(region).not.toContain('tests::negs');
  }, 120_000);

  it('names for `add` exactly the tests that ran it', async () => {
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { code, out } = await run(['covering', '--file', 'src/lib.rs', '--function', 'add']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('tests::adds');
    expect(out).toContain('tests::muls');
    expect(out).not.toContain('tests::negs');
    expect(out).not.toContain('negates');
  }, 120_000);

  it('names only the Cargo cases that entered a source region at runtime', async () => {
    const checkout = await committedCheckout('variance-cargo-reach-', {
      'Cargo.lock': 'version = 4\n\n[[package]]\nname = "cargo-boundary-control"\nversion = "0.1.0"\n',
      'Cargo.toml': '[package]\nname = "cargo-boundary-control"\nversion = "0.1.0"\nedition = "2021"\n',
      'variance.config.json': JSON.stringify({ suites: { integration: { kind: 'integration' } } }),
      'src/lib.rs': 'pub fn recorded_step(value: i32) -> i32 {\n    if value > 0 {\n        value + 1\n    } else {\n        value - 1\n    }\n}\npub mod constants;\n',
      'src/constants.rs': 'pub const fn limit() -> i32 {\n    3\n}\n',
      'src/helper.rs': 'pub fn unrelated_step(value: i32) -> i32 { value * 2 }\n',
      'tests/caller.rs': '#[test]\nfn actual_caller() { assert_eq!(cargo_boundary_control::recorded_step(2), 3); }\n',
      'tests/unrelated.rs': '#[path = "../src/helper.rs"]\nmod helper;\n#[test]\nfn separate_target() { assert_eq!(helper::unrelated_step(2), 4); }\n',
      'tests/compile_time.rs': 'const LIMIT: i32 = cargo_boundary_control::constants::limit();\n#[test]\nfn checks_library_const() { assert_eq!(LIMIT, 3); }\n',
    });
    process.chdir(checkout);
    try {
      const suite = ['--suite', 'integration'];
      expect((await run(['cargo', ...suite, '--', '--test', '*', '--locked'])).code).toBe(EXIT_CLEAN);
      const runtime = await run(['covering', ...suite, '--file', 'src/lib.rs', '--line', '3', '--format', 'json']);
      const compiled = await run(['covering', ...suite, '--file', 'src/constants.rs', '--line', '2', '--format', 'json']);
      expect(runtime.code).toBe(EXIT_CLEAN);
      expect.soft(JSON.parse(runtime.out).tests).toEqual([expect.objectContaining({ file: 'tests/caller.rs', name: 'actual_caller' })]);
      expect(compiled.code).toBe(EXIT_OPERATOR);
      expect(compiled.err).toContain('`src/constants.rs` is not in the index');
    } finally {
      process.chdir(root);
      await rm(checkout, { recursive: true, force: true });
    }
  }, 120_000);
});
