import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { native } from './addon.js';
import { decodeManifest } from './immutable-log.js';
import { openQuestionsStore } from './questions-store-files.js';
import { encodeSourceIndex } from './source-index-format.js';

/** The manifests reads of `path` are handed in turn, then the file's own: writers moving it, then stopping. */
const writers = vi.hoisted(() => ({ path: '', manifests: [] as Buffer[], reads: 0 }));

function moving(file: unknown): Buffer | undefined {
  return file === writers.path && writers.reads < writers.manifests.length ? writers.manifests[writers.reads++] : undefined;
}

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof import('node:fs/promises')>();
  const readFile = (async (file: Parameters<typeof actual.readFile>[0], ...rest: unknown[]) =>
    moving(file) ?? (actual.readFile as (...args: unknown[]) => Promise<Buffer>)(file, ...rest)) as typeof actual.readFile;
  return { ...actual, readFile };
});

vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>();
  const readFileSync = ((file: Parameters<typeof actual.readFileSync>[0], ...rest: unknown[]) =>
    moving(file) ?? (actual.readFileSync as (...args: unknown[]) => Buffer)(file, ...rest)) as typeof actual.readFileSync;
  return { ...actual, readFileSync };
});

/** A log of two segments at `file`, as a store's rows and head are: the reader checks names and lengths, not bytes. */
function published(file: string, ...configs: string[]): void {
  const segments = configs.map((config) => encodeSourceIndex({ config, parses: new Map(), records: new Map(), directories: new Map() }));
  expect(native()!.appendSourceIndex(file, [], false, segments)).toBeNull();
}

/** The same manifest under other bytes: a writer that published again. */
function republished(manifest: Buffer): Buffer {
  const other = Buffer.concat([manifest.subarray(0, 12), Buffer.from(' '), manifest.subarray(12)]);
  other.writeUInt32LE(other.length - 12, 8);
  return other;
}

describe('a questions store opened while writers move its manifest', () => {
  const made: string[] = [];

  beforeEach(() => Object.assign(writers, { path: '', manifests: [], reads: 0 }));
  afterAll(async () => {
    for (const directory of made) await rm(directory, { recursive: true, force: true });
  });

  /** A store at `at`, and a manifest of another store whose segments are not beside it: one a writer moved past. */
  async function store(): Promise<{ at: string; manifest: Buffer; gone: Buffer }> {
    const directory = await mkdtemp(join(tmpdir(), 'variance-questions-store-moved-'));
    made.push(directory);
    const at = join(directory, 'index.help.bin');
    const elsewhere = join(directory, 'other.help.bin');
    published(at, 'rows', 'head');
    published(elsewhere, 'older rows', 'older head');
    return { at, manifest: await readFile(at), gone: await readFile(elsewhere) };
  }

  /** `times` reads that each find a segment gone and the manifest moved since. */
  function moves(gone: Buffer, times: number): Buffer[] {
    return Array.from({ length: times }, () => [gone, republished(gone)]).flat();
  }

  it('opens the store a writer left once the manifest stops, however often the index chain reader would follow it', async () => {
    const { at, manifest, gone } = await store();
    Object.assign(writers, { path: at, manifests: moves(gone, 5) });

    const files = await openQuestionsStore(at);
    files.close();

    const [rows, head] = decodeManifest(manifest);
    expect([files.rows.digest, files.head.digest]).toEqual([rows!.digest, head!.digest]);
    expect(writers.reads).toBe(10);
  });

  it('stops following a manifest that moves under every read at the index chain reader\'s bound', async () => {
    const { at, gone } = await store();
    Object.assign(writers, { path: at, manifests: moves(gone, 64) });

    await expect(async () => openQuestionsStore(at)).rejects.toThrow();
    expect(writers.reads).toBe(16);
  });
});
