import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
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
});
