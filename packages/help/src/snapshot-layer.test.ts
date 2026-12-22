import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { encodeHelpStore, openQuestionsStore, publishHelpStore } from '@variance-authority/sense/names';
import { workspaceSnapshotPath } from './snapshot.js';

/**
 * A store whose manifest names a layer between the rows and the head is told
 * apart from the rows alone: a restamp names what a reader answered from, and
 * rows read without the layer over them are not that. Reading over a layer is
 * `publish-layer.test.ts`'s.
 */

let root: string;
let index: string;

beforeEach(async () => {
  root = realpathSync(await mkdtemp(join(tmpdir(), 'help-snapshot-layer-')));
  index = join(root, 'source-index.bin');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** The store beside the index, its manifest naming `layer` between its rows and its head. */
function layered(): { readonly rows: string; readonly layer: string } {
  const store = encodeHelpStore({ packages: [], deep: [], byPath: [], unfollowed: [], unreadable: [] }, [], {
    root, graphRoot: root, graphDigest: 'digest', generatedAt: '2026-10-18T00:00:00.000Z', readStartedAt: '2026-10-17T23:59:59.000Z',
  });
  const at = workspaceSnapshotPath(index);
  publishHelpStore(at, store.bytes, store.head);
  const manifest = readFileSync(at);
  const header = 12;
  const held = JSON.parse(manifest.toString('utf8', header)) as { segments: { digest: string; length: number }[] };
  const [rows, head] = held.segments;
  // The rows named again as the layer: a segment of this format that holds no layer's columns.
  const json = Buffer.from(JSON.stringify({ ...held, segments: [rows, rows, head] }));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(json.length);
  writeFileSync(at, Buffer.concat([manifest.subarray(0, 8), length, json]));
  return { rows: rows!.digest, layer: rows!.digest };
}

describe('a questions store with a layer', () => {
  it('is opened with the layer, and named by the rows and the layer together', async () => {
    const { rows, layer } = layered();
    const files = await openQuestionsStore(workspaceSnapshotPath(index));
    files.close();
    expect([files.rows.digest, files.layer?.digest, files.digest]).toEqual([rows, layer, `${rows}+${layer}`]);
  });
});
