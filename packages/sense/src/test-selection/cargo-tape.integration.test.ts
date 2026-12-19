import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const { tapeFlags } = (await import('../../dist/test-selection/cargo-stories.js')) as typeof import('./cargo-stories.js');

const program = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../test/fixtures/cargo-threads/main.rs');
const THREAD = 0x8000_0000;

/** Each thread's hits in a tape, and how many times the tape turns from one thread to another. */
function read(tape: Buffer): { hits: Map<number, number>; turns: number } {
  const words = new Uint32Array(tape.buffer, tape.byteOffset, tape.byteLength / 4);
  // The trailer: a 0, then how many hits the limit left off and how many threads it could not tell apart.
  const end = words.length - 5;
  expect(words[end]).toBe(0);
  const hits = new Map<number, number>();
  let thread = -1;
  let turns = 0;
  for (const word of words.subarray(0, end)) {
    if (word >= THREAD) {
      thread = word - THREAD;
      turns += 1;
    } else hits.set(thread, (hits.get(thread) ?? 0) + 1);
  }
  return { hits, turns };
}

describe.skipIf(process.platform === 'win32')('the tape of a program whose threads run at once', () => {
  let directory: string;
  let tape: { hits: Map<number, number>; turns: number };

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), 'variance-authority-tape-'));
    const { flags } = tapeFlags(directory, directory);
    const binary = join(directory, 'threads');
    execFileSync('rustc', ['--edition', '2021', '-C', 'opt-level=0', ...flags.flatMap((flag) => flag.split(' ')), '-o', binary, program], { stdio: ['ignore', 'ignore', 'inherit'] });
    const tapes = join(directory, 'tapes');
    execFileSync('mkdir', [tapes]);
    execFileSync(binary, [], { env: { ...process.env, VARIANCE_AUTHORITY_TAPE: tapes } });
    const [written] = (await readdir(tapes)).filter((name) => name.endsWith('.tape'));
    tape = read(await readFile(join(tapes, written!)));
  }, 120_000);

  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('turns from one thread to another a buffer at a time, not at every block the others ran between', () => {
    const hits = [...tape.hits.values()].reduce((sum, each) => sum + each, 0);
    // Five threads, the main one among them, each writing its hits 16,384 at a time.
    expect(tape.turns).toBeLessThanOrEqual(5 + Math.ceil(hits / 16_384) + 5);
  });

  it('keeps every hit of each worker, the same number for each', () => {
    const workers = [...tape.hits.entries()].filter(([thread]) => thread > 0).map(([, hits]) => hits);
    expect(workers).toHaveLength(4);
    expect(new Set(workers).size).toBe(1);
    expect(workers[0]).toBeGreaterThan(200_000);
  });
});
